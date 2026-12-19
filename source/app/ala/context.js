/* ALA context: is a finding stated as present, negated, uncertain, historical, in a family member, hypothetical
   (to be ruled out), in the clinical history, or only in a recommendation? Phase 2.
   Each cue is a rule with an ID, the words that triggered it and their offsets. A cue reaches only within its clause
   (text.clauses), and pre-cues only across a few words, so "No hemorrhage. Right MCA aneurysm." is not negated.
   Certainty is a named level, never a number: explicit, qualified (probable, likely), unclear (possible, cannot exclude). */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const VERSION = 'context-1.3.2'; // 1.3.0 (Phase 7, IA-6): "artifact limits evaluation of the X aneurysm" is not a hypothetical;
  // 1.3.1 (fixes audit FA-1, FA-2, FA-8, FA-15): "evaluation for" stays hypothetical however it is limited; "evaluation of the X aneurysm is limited" is not
  // 1.3.2 (fix2 audit A N-1, N-3, N-3b): a limited evaluation of unnamed aneurysms stays hypothetical; the history cue after a comma stays unless the clause speaks of this exam; "although ..." reaches only the finding just before it
  const MAX_WORDS = 7; // words allowed between a pre-cue and the finding

  // Cues written before the finding. [rule id, kind, pattern]
  const PRE = [
    ['CX-FAM', 'family', /\b(?:family\s+history|FHx?|(?:mother|father|sister|brother|sibling|parent|aunt|uncle|cousin|grand(?:mother|father|parent)|relative|daughter|son|twin)s?(?:'s)?)\b/gi],
    ['CX-HYP', 'hypothetical', /\b(?:rule\s+out|r\/o|to\s+exclude|evaluat(?:e|ion)\s+for|evaluat(?:e|ion)\s+of\s+(?:the\s+)?(?:[\w-]+\s+){1,4}?for|(?:sensitivity|assessment|screening)\s+for|evaluat(?:e|ion)\s+of|assess(?:ment)?\s+for|screen(?:ing)?\s+for|search(?:ing)?\s+for|look(?:ing)?\s+for|if\s+(?:there\s+is|an?)|in\s+case\s+of|to\s+evaluate\s+for)\b/gi],
    ['CX-NEG', 'negated', /\b(?:no\s+(?:evidence|sign|signs|definite|convincing|demonstrable|visible|residual|other|additional|new|further|discrete|focal|intracranial|significant)?\s*(?:of\s+)?|not?\b|without|negative\s+for|free\s+of|absence\s+of|absent|ruled\s+out|neither|nor)/gi],
    ['CX-HIST', 'historical', /\b(?:history\s+of|h\/o|hx\s+of|known\s+history\s+of|past\s+history\s+of|status\s+post|s\/p|post-?(?:operative|procedural|surgical)|previously\s+(?:clipped|coiled|treated|repaired|embolized|stented)|prior\s+(?:clipping|coiling|treatment|repair|embolization|surgery)\s+of|remote)\b/gi],
    ['CX-UNC', 'uncertain', /\b(?:cannot\s+(?:be\s+)?(?:excluded?|ruled?\s+out)|can\s?not\s+(?:be\s+)?(?:excluded?|ruled?\s+out)|can't\s+(?:be\s+)?(?:excluded?|ruled?\s+out)|not\s+(?:entirely\s+|completely\s+|definitely\s+)?excluded|possible|possibly|questionable|question\s+of|equivocal|indeterminate|uncertain|suspicious\s+for|suspected|suspect|concern(?:ing)?\s+for|may\s+(?:represent|be|reflect)|might\s+(?:represent|be)|could\s+(?:represent|be|reflect)|unlikely(?:\s+to\s+(?:be|represent))?|differential\s+(?:diagnosis\s+)?includes?|versus|vs\.?)(?=\W|$)/gi],
    ['CX-QUAL', 'qualified', /\b(?:probable|probably|likely|most\s+likely|favou?red?|favou?rs|suggest(?:s|ive\s+of)?|presumed|presumably|apparent(?:ly)?)\b/gi],
  ];
  // Cues written after the finding.
  const POST = [
    ['CX-NEG-POST', 'negated', /^\W*(?:(?:measuring\s+)?[\d.]+(?:\s*(?:x|×)\s*[\d.]+)*\s*(?:mm|cm)\b\W*)?(?:(?:on|in)\s+(?:the\s+)?(?:prior|previous)\s+\w+\W+)?(?:\w+\W+){0,4}?(?:is|are|was|were|has\s+been|have\s+been)?\s*(?:not\s+(?:well\s+)?(?:seen|identified|visuali[sz]ed|demonstrated|present|appreciated|evident|detected|confirmed)|no\s+longer\s+(?:seen|identified|visuali[sz]ed|present|demonstrated|evident)|absent|excluded|ruled\s+out|resolved)\b/i],
    ['CX-UNC-POST', 'uncertain', /^\W*(?:\w+\W+){0,4}?(?:cannot\s+be\s+(?:excluded|ruled\s+out)|can\s?not\s+be\s+(?:excluded|ruled\s+out)|(?:is\s+|are\s+)?not\s+(?:entirely\s+|completely\s+|definitely\s+)?(?:excluded|ruled\s+out)|(?:is\s+)?unlikely|(?:could|may|might)\s+(?:represent|be|reflect)|is\s+possible|is\s+questionable|versus|vs\.?|or\s+(?:an?\s+)?infundibul|\?)/i],
    ['CX-NEG-COLON','negated',/^\s*[:\-–]\s*(?:none|absent|negative|not\s+(?:seen|identified|present))\b/i],
    ['CX-HIST-POST','historical',/^\s*(?:clipping|coiling|embolization|embolisation|repair|surgery)\b/i],
    // "outpouching at the left PCOM origin, likely an infundibulum": the finding is called something other than an aneurysm (Phase 7 A5)
    ['CX-INF-POST', 'uncertain', /^\W*(?:\w+\W+){0,8}?(?:likely|probably|most\s+likely|favou?red\s+to\s+(?:represent|be)|favou?ring|consistent\s+with|compatible\s+with|suggestive\s+of|representing|which\s+(?:likely|probably|may|most\s+likely)\s+(?:represents?|be|is))\s+(?:an?\s+|the\s+)?(?:infundibul\w*|(?:vessel|vascular|arterial|branch)\s+(?:origin|loop|tortuosity)|junctional\s+dilat\w*)/i],
    // fixes audit FA-15: "a 2 mm left PCOM aneurysm, although an infundibulum cannot be excluded": the other reading is still open
    ['CX-ALT-POST', 'uncertain', /^\W*(?:[\w.]+\W+){0,6}?(?:although|though|but|however)\W+(?:(?:an?|the)\s+)?(?:infundibul\w*|junctional\s+dilat\w*|(?:vessel|vascular)\s+loop|tortuous\s+(?:vessel|segment)|prominent\s+(?:vessel|origin)|conical\s+origin|vessel\s+origin)\b[^.;]{0,30}?(?:cannot\s+be\s+(?:excluded|ruled\s+out)|can\s?not\s+be\s+(?:excluded|ruled\s+out)|is\s+(?:also\s+)?(?:possible|not\s+excluded|a\s+consideration)|may\s+be\s+considered|(?:could|may)\s+(?:also\s+)?be\s+(?:considered|possible))/i],
    ['CX-QUAL-POST', 'qualified', /^\W*(?:\w+\W+){0,3}?(?:is\s+(?:probable|likely)|likely)\b/i],
  ];
  // Words that look like negation but are about change, not absence ("no change", "not enlarged").
  const PSEUDO = /^(?:no|not|without)\s+(?:significant\s+|appreciable\s+|definite\s+|interval\s+|substantial\s+|measurable\s+|further\s+)*(?:change|changes|changed|increase|increased|enlarge|enlarged|enlargement|growth|grown|difference|interval)\b|^not\s+only\b|^no\s+longer\b|^(?:no|without)\s+(?:(?:definite|convincing|other)\s+)?(?:evidence|signs?)\s+(?:of\s+)?(?:(?:significant|appreciable|definite|interval|substantial|measurable|further|new)\s+)*(?:(?:change|changes|increase|enlargement|growth)\s+(?:of|in|within)|(?:rupture|hemorrhage|haemorrhage|bleed(?:ing)?|leak(?:age)?)\s+(?:of|from))\b/i;
  const RECOMMEND = /\b(?:recommend(?:ed|s|ation)?|advise[ds]?|suggest(?:ed)?\s+(?:follow|further|repeat|a\s)|consider(?:ation)?|should\s+be|follow-?up\s+(?:imaging|CTA|MRA|DSA|study|exam)\s+(?:is|in|at))\b/i;
  const TERMINATOR = /[;:]|\b(?:but|however|although|though|whereas|except|apart\s+from|aside\s+from|other\s+than|which|while)\b|,\s*and\s+(?:a|an|the|there|this|these|two|three|multiple|several|\d)\b/i;

  const words = (s) => (s.match(/[A-Za-z0-9]+/g) || []).length;

  // Context of the span [s, e) inside its clause. `section` is the sentence's section name.
  function assess(text, clause, s, e, opts) {
    const o = opts || {}; const cues = [];
    const pre = text.slice(clause.start, s);
    for (const [rule, kind, re] of PRE) {
      re.lastIndex = 0; let m;
      while ((m = re.exec(pre))) {
        if (m[0].length === 0) { re.lastIndex++; continue; }
        const cs = clause.start + m.index, ce = cs + m[0].length; const between = text.slice(ce, s);
        if (kind === 'negated' && PSEUDO.test(text.slice(cs, Math.min(clause.end, cs + 60)))) continue;
        if (kind === 'negated' && /^not?$/i.test(m[0].trim()) && /^\s*(?:only|all)\b/i.test(text.slice(ce, ce + 6))) continue;
        if (TERMINATOR.test(between)) continue;
        // fixes audit FA-2: "In this patient with a history of aneurysm, the right MCA aneurysm measures 5 mm": after a comma a new
        // noun phrase starts the finding of this exam, so the history cue does not reach it
        // fix2 audit A N-3: only when the rest of the clause speaks of this exam ("measures", "now", "is again seen") and not of
        // the past ("measured 3 mm at diagnosis", "was coiled in 2015"); otherwise the history cue stays
        if (kind === 'historical' && /,\s*(?:with\s+)?(?:the|there|a|an|this|these)\b/i.test(between)) {
          const rest = text.slice(e, clause.end);
          const nowish = /\b(?:measures|measuring|now|currently|today|remains?|again\s+(?:seen|noted|identified|demonstrated)|(?:is|are)\s+(?:again\s+)?(?:seen|noted|identified|present|unchanged|stable|larger|smaller|demonstrated))\b/i.test(rest);
          const pastish = /\b(?:measured|was|were|at\s+(?:the\s+time\s+of\s+)?(?:diagnosis|presentation|treatment)|(?:in|from|since)\s+(?:19|20)\d\d|initially|originally|coiled|clipped|treated|embolized|embolised|repaired|stented|first\s+(?:seen|noted|identified|described|diagnosed|found))\b/i.test(rest);
          if (nowish && !pastish) continue;
        }
        // FA-8 and IA-6: "Evaluation of the left MCA aneurysm is limited by streak artifact", "artifact limits evaluation of the
        // left MCA aneurysm" speak of a known aneurysm. fix2 audit A N-1: only when that aneurysm is named ("the", "this", a side
        // or a size); "Evaluation of small aneurysms is limited", "Motion precludes evaluation of small aneurysms" are about
        // the exam, so the cue stays and no aneurysm record is made
        if (rule === 'CX-HYP' && /^evaluat\w*\s+of$/i.test(m[0].trim())) {
          const named = /^\s*(?:the|this|these|that|known|previously\s+\w+|right|left|bilateral|an?\s+(?:approximately\s+|about\s+)?[\d.]+\s*(?:mm|cm)|[\d.]+\s*(?:mm|cm))\b/i.test(between);
          const limBefore = /\b(?:limit(?:s|ed|ing)?|degrad(?:es?|ed|ing)|obscur(?:es?|ed|ing)|hamper(?:s|ed|ing)?|suboptimal|reduc(?:es?|ed|ing)|preclud(?:es?|ed|ing)|compromis(?:es?|ed|ing)|impair(?:s|ed|ing)?|restrict(?:s|ed|ing)?)\s+(?:the\s+|our\s+|further\s+)?$/i.test(text.slice(clause.start, cs));
          const limAfter = /^\W*(?:\w+\W+){0,3}?(?:is|was|are|were|remains?)\s+(?:somewhat\s+|markedly\s+|severely\s+|significantly\s+)?(?:limited|degraded|suboptimal|obscured|compromised|hampered|impaired|restricted|precluded|difficult)\b/i.test(text.slice(e, clause.end));
          if (named && (limBefore || limAfter)) continue;
        }
        const limit = kind === 'family' ? 40 : kind === 'historical' ? 9 : MAX_WORDS;
        if (words(between) > limit) continue;
        cues.push({ rule, kind, start: cs, end: ce, text: text.slice(cs, ce) });
      }
    }
    const post = text.slice(e, clause.end);
    for (const [rule, kind, re] of POST) {
      const alt = rule === 'CX-ALT-POST'; const src = alt && o.sentenceText != null ? text.slice(e, Math.max(clause.end, o.sentenceStart + o.sentenceText.length)) : post;
      const m = src.match(re); if (!m) continue;
      const between = src.slice(0, m.index + m[0].length); if (alt && /[;]/.test(between)) continue;
      // fix2 audit A N-3b: "a 6 mm basilar tip aneurysm and a small left PCOM outpouching, although an infundibulum cannot be
      // excluded": the other reading belongs to the finding just before "although", not to one earlier in the list
      if (alt) { const k = between.search(/\b(?:although|though|but|however)\b/i); if (k > 0 && /\band\b|\b(?:aneurysms?|outpouchings?|bulges?|blebs?|dilat\w*|infundibul\w*|sacs?)\b/i.test(between.slice(0, k))) continue; } if (!alt && rule !== 'CX-NEG-COLON' && TERMINATOR.test(between.replace(/\bversus\b|\bvs\.?/i, '').replace(rule === 'CX-INF-POST' ? /\bwhich\b/i : /$^/, ''))) continue;
      cues.push({ rule, kind, start: e + m.index, end: e + m.index + m[0].length, text: text.slice(e + m.index, e + m.index + m[0].length) });
    }
    // "cannot be excluded", "is not excluded", "can not be ruled out" are doubt, not absence: a negation cue inside or
    // ending with such a doubt cue is dropped (rule CX-UNC-OVER-NEG, ALA2-01)
    const unc = cues.filter((c) => c.kind === 'uncertain');
    for (let i = cues.length - 1; i >= 0; i--) {
      const c = cues[i]; if (c.kind !== 'negated') continue;
      if (unc.some((u) => c.start < u.end && c.end > u.start) || (c.rule === 'CX-NEG-POST' && /(?:excluded|ruled\s+out)$/i.test(c.text) && unc.some((u) => u.rule === 'CX-UNC-POST'))) { cues.splice(i, 1); }
    }
    const has = (k) => cues.some((c) => c.kind === k);
    const negPostPrior = has('negated') && cues.some((c) => c.rule === 'CX-NEG-POST') && /\b(?:previously|prior|known|earlier|previous)\b/i.test(pre + ' ' + post.slice(0, 40));
    // section and sentence cues
    if (o.section === 'history') cues.push({ rule: 'CX-SEC-HIST', kind: 'indication', start: o.sentenceStart, end: o.sentenceStart, text: '', note: 'clinical history section' });
    if (o.section === 'technique') cues.push({ rule: 'CX-SEC-TECH', kind: 'technique', start: o.sentenceStart, end: o.sentenceStart, text: '', note: 'technique section' });
    if (o.section === 'recommendation') cues.push({ rule: 'CX-SEC-REC', kind: 'recommendation', start: o.sentenceStart, end: o.sentenceStart, text: '', note: 'recommendation section' });
    else if (o.sentenceText && RECOMMEND.test(o.sentenceText)) {
      // Phase 7 A1: "3 mm right PCOM aneurysm, for which follow-up CTA is recommended" describes the aneurysm; only a
      // finding named after the recommendation words ("recommend follow-up of the ... aneurysm") is recommendation-only
      const m = o.sentenceText.match(RECOMMEND); const rs = o.sentenceStart + m.index;
      cues.push({ rule: rs < s ? 'CX-REC' : 'CX-REC-AFTER', kind: rs < s ? 'recommendation' : 'recommendation-later', start: rs, end: rs + m[0].length, text: m[0] });
    }

    // Status, in order of precedence. Absence of a cue is "present"; nothing is ever inferred from missing words.
    let status = 'present', rule = 'CX-DEFAULT';
    const pick = (k, st) => { const c = cues.find((x) => x.kind === k); if (c) { status = st; rule = c.rule; return true; } return false; };
    if (!pick('indication', 'indication') && !pick('technique', 'technique') && !pick('family', 'family') && !pick('hypothetical', 'hypothetical')) {
      if (negPostPrior) { status = 'not-seen-now'; rule = 'CX-NOTSEEN'; }
      else if (!pick('negated', 'negated') && !pick('historical', 'historical') && !pick('uncertain', 'uncertain')) pick('recommendation', 'recommendation');
    }
    const certainty = has('uncertain') ? 'unclear' : has('qualified') || (status === 'negated' && /definite|convincing/i.test(cues.filter((c) => c.kind === 'negated').map((c) => c.text).join(' '))) ? 'qualified' : 'explicit';
    return { status, certainty, rule, cues };
  }

  const STATUS_LABEL = { present: 'described as present', negated: 'stated as absent', uncertain: 'uncertain (possible / cannot exclude)', historical: 'history only (earlier or treated)', family: 'family member, not this patient', hypothetical: 'to be ruled out (not a finding)', indication: 'in the clinical history (not this exam\'s finding)', technique: 'in the technique section', recommendation: 'in a recommendation only', 'not-seen-now': 'earlier aneurysm stated as not seen now', 'post-treatment': 'after treatment (residual, recurrence or remnant wording)' };
  const api = { VERSION, assess, STATUS_LABEL, PSEUDO };
  ALA.context = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
