/* ALA radiologist statements about change: enlarged, stable, decreased, new, again seen, no longer seen, hard to
   compare. Phase 2 records what the radiologist WROTE, with the sentence, and which aneurysm it is about (one, all,
   or unclear). It never computes a change from numbers (that is Phase 3), and a statement is never turned into a
   growth category here. Statements are read in sentences about an aneurysm, and in a sentence that says nothing but the
   change ("No interval change.", ALA3-03), so "ventricles are stable" is not taken. A negated change word ("no evidence of
   enlargement", "not appreciably larger") is a no-change statement (ALA3-01), and a hedged one ("questionable",
   "cannot be excluded", "probably") is flagged hedged, so Phase 3 never uses it as a direction (ALA3-02). */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const TX = ALA.text || (isNode ? require('./text.js') : null);
  const VERSION = 'statements-1.2.2'; // 1.2.1: "smaller than 2 mm" is a limit (fixes audit FA-4); 1.2.2: fix2 audit A N-6, N-7

  // [rule id, kind, pattern]. Order matters: the first kind that matches a stretch of words keeps it.
  const KINDS = [
    ['ST-HARD', 'hard to compare', /\b(?:difficult|hard|not\s+possible|unable)\s+to\s+(?:compare|assess\s+(?:for\s+)?(?:change|interval))|\bnot\s+(?:directly\s+)?comparable\b|\bcannot\s+be\s+(?:directly\s+)?compared\b|\blimits?\s+(?:the\s+)?comparison\b|\bcomparison\s+is\s+limited\b|\bdifferent\s+(?:technique|modality|imaging\s+technique)/gi],
    // "no evidence of (interval) enlargement", "without evidence of growth", "no signs of increase in size" (ALA3-01)
    ['ST-NOGROW', 'no enlargement stated', /\b(?:no|without)\s+(?:(?:definite|convincing|imaging|radiographic|angiographic)\s+)?(?:evidence|signs?|findings?)\s+(?:of|for|to\s+suggest)\s+(?:(?:significant|appreciable|definite|measurable|interval|further|any)\s+){0,3}(?:enlargement|enlarging|increase(?:\s+in\s+size)?|growth)\b|\bno\s+(?:significant\s+|appreciable\s+|definite\s+|measurable\s+|interval\s+|further\s+){0,3}(?:enlargement|increase\s+in\s+size|growth|increase)\b|\bnot\s+(?:significantly\s+)?(?:enlarged|increased|grown)\b|\bwithout\s+(?:significant\s+|interval\s+|further\s+){0,2}(?:enlargement|growth|increase)\b/gi],
    // "no evidence of decrease", "no interval decrease", "not smaller" (ALA3-01): no decrease is stated, which is not a direction
    ['ST-NOSHRINK', 'no decrease stated', /\b(?:no|without)\s+(?:(?:definite|convincing)\s+)?(?:(?:evidence|signs?)\s+(?:of|for)\s+)?(?:(?:significant|appreciable|definite|measurable|interval|further|any)\s+){0,3}(?:decrease(?:\s+in\s+size)?|reduction(?:\s+in\s+size)?|regression|shrinkage)\b|\bnot\s+(?:significantly\s+)?(?:decreased|smaller|reduced)\b/gi],
    ['ST-NOCHANGE', 'stable or unchanged', /\b(?:stable|unchanged|no\s+(?:significant\s+|appreciable\s+|substantial\s+){0,2}(?:interval\s+)?change|(?:no|without)\s+(?:evidence|signs?)\s+of\s+(?:significant\s+|appreciable\s+){0,1}(?:interval\s+)?change|without\s+(?:significant\s+)?(?:interval\s+)?change|similar\s+(?:in\s+)?(?:size|appearance)|not\s+(?:significantly\s+|appreciably\s+|substantially\s+|meaningfully\s+)?changed|remains?\s+(?:the\s+)?same\s+size|again\s+measures\s+the\s+same)\b/gi],
    ['ST-NONEW', 'no new aneurysm', /\bno\s+(?:new|de\s+novo|additional\s+new)\s+(?:intracranial\s+)?aneurysms?\b/gi],
    ['ST-GROW', 'enlarged', /\b(?:(?:interval\s+)?(?:enlargement|enlarged|enlarging|growth|grown|increase(?:d)?\s+in\s+size|increased|larger|bigger)|has\s+(?:enlarged|grown|increased))\b/gi],
    ['ST-SHRINK', 'decreased', /\b(?:(?:interval\s+)?(?:decrease(?:d)?(?:\s+in\s+size)?|smaller|reduced\s+in\s+size|reduction\s+in\s+size|shrunk|regressed|regression))\b/gi],
    ['ST-NOTSEEN', 'not seen now', /\b(?:no\s+longer\s+(?:seen|visuali[sz]ed|identified|demonstrated|evident|present)|(?:is|are)\s+not\s+(?:seen|visuali[sz]ed|identified|demonstrated)\s+(?:on|in)\s+(?:the\s+)?(?:current|present|today)|not\s+(?:seen|visuali[sz]ed)\s+on\s+(?:the\s+)?(?:current|present|this)\s+(?:study|exam|examination))\b/gi],
    ['ST-NEW', 'new', /\b(?:new|newly\s+(?:seen|identified|demonstrated|apparent)|de\s+novo|not\s+(?:seen|present|identified)\s+on\s+(?:the\s+)?prior)\b/gi],
    ['ST-AGAIN', 'again seen / previously described', /\b(?:again\s+(?:seen|noted|demonstrated|identified|visuali[sz]ed)|re-?demonstrated|previously\s+(?:seen|described|demonstrated|identified|noted|reported|known)|known|redemonstration)\b/gi],
  ];
  const DEGREE = /\b(slight(?:ly)?|mild(?:ly)?|minimal(?:ly)?|subtle|small|minor|significant(?:ly)?|marked(?:ly)?|substantial(?:ly)?|considerabl[ey]|dramatic(?:ally)?|questionabl[ey]|possibl[ey]|probabl[ey]|likely)\s+(?:\w+\s+){0,1}$/i;
  const ALL = /\b(?:all|both|each|multiple|the\s+(?:two|three|aneurysms)|aneurysms\s+(?:are|remain|have)|these\s+aneurysms)\b/i;
  // A negation a few words before "larger", "enlarged", "smaller" in the same clause, with no punctuation between:
  // "not definitely enlarged", "no appreciably larger" (ALA3-01). "no longer" and "not only" are not negation here.
  const NEG_BEFORE = /\b(?:no|not|without|nor|never|negative\s+for|absence\s+of)\b((?:\s+[\w-]+){0,4})\s*$/i;
  // Doubt around a change word (ALA3-02): before it ("questionable", "possibly", "may have", "not definitely") or after it
  // ("cannot be excluded", "is not entirely excluded", "is questionable", "?").
  const HEDGE_BEFORE = /\b(?:questionabl[ey]|possibl[ey]|probabl[ey]|likely|may|might|could|perhaps|suspect(?:ed)?|suspicious\s+for|suggest(?:s|ed|ive\s+of|ing)?|equivocal(?:ly)?|borderline|apparent(?:ly)?|presumabl[ey]|uncertain|not\s+(?:definitely|clearly|convincingly|certainly|definitively))\b/i;
  const HEDGE_AFTER = /^\W*(?:[\w-]+\s+){0,3}?(?:(?:cannot|can\s*not|could\s+not|can't|is\s+not|not)\s+(?:be\s+)?(?:entirely\s+|completely\s+|definitely\s+|totally\s+|fully\s+)?(?:excluded|ruled\s+out)|(?:is|are|was|were)\s+(?:uncertain|questionable|equivocal|possible|suspected|not\s+certain|difficult\s+to\s+(?:assess|exclude)))|^\s*\?/i;
  // A sentence with no aneurysm word is read for a change statement only when it says nothing else, such as
  // "No interval change.", "Grossly unchanged.", "Slight enlargement cannot be excluded." (ALA3-03). "Ventricles are
  // stable" or "Follow-up to assess for growth" have other words and are not read. Words about the exam as a whole
  // ("otherwise", "the examination") make the statement one about the exam, not tied to an aneurysm.
  const FILLER = new Set(['no', 'not', 'without', 'is', 'are', 'was', 'were', 'has', 'have', 'been', 'be', 'it', 'remains', 'remain', 'appears', 'appear', 'the', 'a', 'an', 'in', 'of', 'size', 'sizes', 'dimension', 'dimensions', 'appearance', 'morphology', 'configuration', 'grossly', 'overall', 'essentially', 'largely', 'interval', 'significant', 'significantly', 'appreciable', 'appreciably', 'definite', 'definitely', 'measurable', 'substantial', 'evidence', 'sign', 'signs', 'any', 'further', 'since', 'from', 'compared', 'comparison', 'with', 'to', 'than', 'prior', 'previous', 'last', 'earlier', 'study', 'studies', 'exam', 'examination', 'scan', 'imaging', 'cta', 'mra', 'dsa', 'ct', 'mri', 'angiogram', 'angiography', 'dated', 'and', 'or', 'otherwise', 'findings', 'also', 'again', 'there', 'can', 'cannot', 'could', 'excluded', 'ruled', 'out', 'entirely', 'completely', 'may', 'might', 'possibly', 'possible', 'probably', 'questionable', 'questionably', 'likely', 'slight', 'slightly', 'mild', 'mildly', 'minimal', 'minimally', 'subtle', 'small', 'minor', 'marked', 'markedly', 'very', 'perhaps', 'apparent', 'apparently', 'stated', 'impression', 'findings:', 'year', 'years', 'month', 'months']);
  const EXAM_WIDE = /\b(?:otherwise|examination|exam|study|findings|scan)\b/i;
  function standaloneKind(senText, s, e, sentenceStart) {
    const rest = (senText.slice(0, s - sentenceStart) + ' ' + senText.slice(e - sentenceStart)).toLowerCase().replace(/\d+(?:[./-]\d+)*/g, ' ');
    const words = rest.split(/[^a-z']+/).filter(Boolean);
    if (!words.every((w) => FILLER.has(w))) return '';
    return EXAM_WIDE.test(rest) ? 'exam' : 'alone';
  }

  const phraseStart = (x) => Math.min(x.span.start, x.location && x.location.start != null && x.location.start >= 0 && x.location.start < x.span.start ? x.location.start : Infinity, x.location && x.location.sideStart != null && x.location.sideStart >= 0 && x.location.sideStart < x.span.start ? x.location.sideStart : Infinity);
  let seq = 0;
  function find(text, split, mentions, lesions, reportId) {
    const out = []; seq = 0; const lesionCount = lesions.filter((L) => L.kind === 'aneurysm').length;
    const aneSentences = new Set(mentions.filter((m) => m.countable).map((m) => m.sentenceIdx));
    for (const sen of split.sentences) {
      const ments = mentions.filter((m) => m.sentenceIdx === sen.idx && m.countable);
      // a sentence with no aneurysm word is read if it refers back ("It is unchanged") right after an aneurysm sentence
      const refers = !ments.length && aneSentences.has(sen.idx - 1) && /^\s*(?:it|this|the\s+(?:aneurysm|sac|dome|lesion|outpouching)|which)\b/i.test(sen.text);
      if (sen.section === 'history' || sen.section === 'technique') continue;
      // otherwise a sentence with no aneurysm word, in a report that describes an aneurysm, is read for "hard to compare"
      // (kept for the whole exam) and for a change statement that stands alone ("No interval change.", ALA3-03)
      const alone = !ments.length && !refers && lesionCount > 0;
      if (!ments.length && !refers && !alone) continue;
      for (const cl of TX.clauses(sen)) {
        const taken = [];
        for (const [rule, kind, re] of KINDS) {
          if (alone && ['ST-NEW', 'ST-AGAIN', 'ST-NONEW', 'ST-NOTSEEN'].includes(rule)) continue;
          re.lastIndex = 0; const seg = text.slice(cl.start, cl.end); let m;
          while ((m = re.exec(seg))) {
            const s = cl.start + m.index, e = s + m[0].length;
            if (taken.some(([a, b]) => s < b && e > a)) continue;
            // "new" only next to an aneurysm word ("a new 2 mm aneurysm"), not "new hemorrhage" elsewhere in the clause
            // "the left ICA aneurysm is new": new right after the aneurysm word (ALA2-20)
            // the aneurysm phrase starts at its side or location word: "New left posterior communicating artery aneurysm" (ALA3-04)
            if (rule === 'ST-NEW' && !ments.some((x) => { const p0 = phraseStart(x); return p0 >= e && p0 - e <= 30; }) && !ments.some((x) => x.span.end <= s && /^\s+(?:is|are|appears?|appears\s+to\s+be)\s+(?:a\s+)?$/i.test(text.slice(x.span.end, s))) && !/^\s*(?:since|compared|from)/i.test(text.slice(e, e + 12))) continue;
            if (rule === 'ST-AGAIN' && /^known$/i.test(m[0]) && !ments.some((x) => x.span.start >= e && x.span.start - e <= 30)) continue;
            // fix2 audit A N-6: "larger than 4 mm on the prior exam", "smaller than 5 mm previously" compare with the earlier exam
            if ((rule === 'ST-GROW' || rule === 'ST-SHRINK') && /^\s*than\s+(?:approximately\s+|about\s+)?(?:\d|\.\d|[a-z]+\s+(?:mm|cm))/i.test(text.slice(e, e + 30)) && !/^\s*than\s+(?:approximately\s+|about\s+)?[\d.]+\s*(?:mm|cm)\W*(?:\(?\s*)?(?:previously|prior|before|earlier|on\s+(?:the\s+)?(?:prior|previous|earlier|last)|in\s+(?:the\s+)?(?:prior|previous|earlier)|at\s+baseline)\b/i.test(text.slice(e, e + 60))) continue;
            // fix2 audit A N-7: "4 mm or smaller", "5 mm or larger" are size limits, not change
            if ((rule === 'ST-GROW' || rule === 'ST-SHRINK') && /[\d.]\s*(?:mm|cm)\s+or\s*$/i.test(text.slice(Math.max(cl.start, s - 16), s))) continue; // "no aneurysm larger than 3 mm", "is smaller than 2 mm" (fixes audit FA-4) are size limits, not change
            // "the larger of two aneurysms", "the smaller right MCA aneurysm", "larger on the right" compare two aneurysms, not two exams (ALA2-12)
            if ((rule === 'ST-GROW' || rule === 'ST-SHRINK') && /^(?:larger|bigger|smaller)$/i.test(m[0]) && (/\b(?:the|a)\s+$/i.test(text.slice(Math.max(cl.start, s - 6), s)) || /^\s+(?:of\b|one\b|on\s+the\s+(?:right|left)|(?:right|left)\b|(?:\w+\s+){0,3}aneurysm)/i.test(text.slice(e, e + 40))) && !/\b(?:than\s+(?:on\s+)?(?:the\s+)?(?:prior|previous|before)|since|compared|interval|now)\b/i.test(text.slice(e, Math.min(cl.end, e + 40)))) continue;
            if (rule === 'ST-HARD' && out.some((o) => o.rule === 'ST-HARD' && o.sentenceIdx === sen.idx)) continue; // one per sentence
            // a stand-alone sentence is read only when it says nothing but the change ("Grossly unchanged.")
            const how = alone && rule !== 'ST-HARD' ? standaloneKind(sen.text, s, e, sen.start) : '';
            if (alone && rule !== 'ST-HARD' && !how) continue;
            taken.push([s, e]);
            const before = text.slice(Math.max(cl.start, s - 50), s), after = text.slice(e, Math.min(cl.end, e + 60));
            const deg = (text.slice(Math.max(cl.start, s - 25), s).match(DEGREE) || [])[1] || '';
            const st = { stmtId: `${reportId}-T${++seq}`, reportId, sentenceIdx: sen.idx, section: sen.section, span: { start: s, end: e }, raw: m[0], kind, rule, degree: deg.toLowerCase(), mentionId: null, lesionId: null, scope: 'unclear', scopeReason: '', flags: [], hedged: false, hedge: '' };
            // negation just before a change word turns it into "no enlargement" / "no decrease" (ALA3-01)
            const nb = (rule === 'ST-GROW' || rule === 'ST-SHRINK') && before.match(NEG_BEFORE);
            if (nb && !/^\s+(?:longer|only)\b/i.test(nb[1])) { st.kind = rule === 'ST-GROW' ? 'no enlargement stated' : 'no decrease stated'; st.rule = rule + '-NEG'; st.flags.push('negated_change_word'); const ns = s - before.length + before.search(NEG_BEFORE); st.span = { start: ns, end: e }; st.raw = text.slice(ns, e); taken.push([ns, e]); }
            // doubt around the change word: the statement is kept, flagged, and never used as a direction (ALA3-02)
            if (rule !== 'ST-HARD' && rule !== 'ST-NONEW') {
              const hb = before.slice(-35).match(HEDGE_BEFORE), ha = after.match(HEDGE_AFTER);
              if (hb || ha) { st.hedged = true; st.hedge = (hb ? hb[0] : ha[0].replace(/^\W+/, '')).trim().toLowerCase(); st.flags.push('hedged'); }
            }
            if (alone && rule === 'ST-HARD') { st.scope = 'report'; st.scopeReason = 'said about the whole comparison, in a sentence with no aneurysm word'; }
            else if (alone) {
              const L = lesions.filter((x) => x.kind === 'aneurysm'); st.flags.push('no_aneurysm_word');
              if (how === 'exam') { st.scope = 'unclear'; st.scopeReason = 'said about the exam as a whole ("otherwise", "the examination"), not tied to one aneurysm'; }
              else if (L.length === 1) { st.scope = 'one'; st.lesionId = L[0].lesionId; st.mentionId = L[0].mentions[0].mentionId; st.scopeReason = 'a sentence with no aneurysm word; the report describes one aneurysm'; }
              else { st.scope = 'unclear'; st.scopeReason = 'a sentence with no aneurysm word, and the report describes more than one aneurysm'; }
            } else scope(text, cl, sen, st, ments, lesions, lesionCount, refers);
            out.push(st);
          }
        }
      }
    }
    return out;
  }

  function scope(text, cl, sen, st, ments, lesions, lesionCount, refers) {
    const inClause = ments.filter((x) => x.span.start >= cl.start && x.span.end <= cl.end);
    const pool = inClause.length ? inClause : ments;
    const uniq = pool.filter((x, i, a) => a.findIndex((y) => y.lesionId === x.lesionId) === i);
    if (st.rule === 'ST-NONEW') { st.scope = 'report'; st.scopeReason = 'about the whole exam'; const neg = ments.find((x) => x.status === 'negated'); if (neg) st.mentionId = neg.mentionId; return; }
    if (ALL.test(sen.text) && lesionCount > 1) { st.scope = 'all'; st.scopeReason = 'the sentence speaks of all or both aneurysms'; return; }
    if (refers) {
      const L = lesions.filter((x) => x.kind === 'aneurysm');
      if (L.length === 1) { st.scope = 'one'; st.lesionId = L[0].lesionId; st.mentionId = L[0].mentions[0].mentionId; st.scopeReason = 'refers back ("it", "the aneurysm"); the report describes one aneurysm'; }
      else { st.scope = 'unclear'; st.scopeReason = 'refers back, but the report describes more than one aneurysm'; }
      return;
    }
    if (uniq.length === 1 && uniq[0].lesionId) { st.scope = 'one'; st.mentionId = uniq[0].mentionId; st.lesionId = uniq[0].lesionId; st.scopeReason = inClause.length ? 'aneurysm in the same clause' : 'the only aneurysm in the sentence'; return; }
    if (uniq.length === 1 && !uniq[0].lesionId) { st.scope = 'unclear'; st.mentionId = uniq[0].mentionId; st.scopeReason = 'the aneurysm word in this sentence could be more than one aneurysm'; return; }
    // "Right MCA aneurysm 4 mm and left MCA aneurysm 3 mm, unchanged": a word after a comma at the end may cover all of them
    const lastEnd = Math.max(...inClause.map((x) => x.span.end));
    if (inClause.length && new Set(inClause.map((x) => x.lesionId)).size > 1 && st.span.start > lastEnd && /,\s*(?:\w+\s+){0,2}$/.test(text.slice(lastEnd, st.span.start))) { st.scope = 'unclear'; st.scopeReason = 'written after a list of aneurysms: it may cover all of them or only the last'; st.flags.push('several_aneurysms_in_sentence'); return; }
    // several aneurysms in the sentence: the nearest one in the clause, only if clearly closer
    const dist = (x) => (x.span.end <= st.span.start ? st.span.start - x.span.end : x.span.start - st.span.end);
    const sorted = inClause.slice().sort((a, b) => dist(a) - dist(b));
    if (sorted.length >= 2 && dist(sorted[0]) * 2 < dist(sorted[1]) && sorted[0].lesionId) { st.scope = 'one'; st.mentionId = sorted[0].mentionId; st.lesionId = sorted[0].lesionId; st.scopeReason = 'nearest of several aneurysms in the clause'; st.flags.push('several_aneurysms_in_sentence'); return; }
    st.scope = 'unclear'; st.scopeReason = 'more than one aneurysm could be meant'; st.flags.push('several_aneurysms_in_sentence');
  }

  const api = { VERSION, find, KINDS };
  ALA.statements = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
