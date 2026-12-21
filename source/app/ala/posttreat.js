/* ALA post-treatment analysis (Phase 4): what the reports say about a treated aneurysm after its treatment.
   Spec section 6 and the post-treatment categories of section 9.
   Rules:
   - Only exams of a treated aneurysm count. An exam after the treatment is a follow-up; the procedure report itself is
     the "immediate result", kept apart; an exam whose phase is not known is listed and never counted.
   - Findings come from report words, clause by clause, each with its rule, sentence and exact words:
       complete occlusion (incl. "no residual filling", Raymond 1), near-complete, residual neck (Raymond 2),
       residual sac (Raymond 3), residual (part not named), incomplete occlusion, persistent filling, recanalization,
       recurrence, coil compaction (kept apart: it is not filling), residual change (stable, larger, smaller, new),
       retreatment recommended, stent and flow diverter findings, parent vessel, thrombus, complications.
   - Missing words are missing information: an exam that does not mention occlusion never counts as complete occlusion.
   - Residual filling is not recurrence. "No recurrence" is not complete occlusion. A new aneurysm at another site is
     never called recurrence (it is noted).
   - Hedged or "limited by artifact" wording gives "uncertain", never a status. Complete occlusion and filling stated
     for the same aneurysm on one exam give "conflicting", for review.
   - Findings are tied to one aneurysm only through the aneurysm named in the clause or sentence. With no aneurysm
     named, they are tied only when the patient has exactly one treated aneurysm and the report names no other one;
     that link is flagged. Otherwise they are listed as not tied, for review.
   - Post-treatment sizes are listed only. They are never compared and never used for pretreatment growth.
   - Retreatment performed needs two treatment dates (treatment.js); words alone are "retreatment words, date not known".
   - The latest status is from the latest follow-up exam that reports one; if a later follow-up is silent, that is said. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const TX = ALA.text || (isNode ? require('./text.js') : null);
  const TL = ALA.timeline || (isNode ? require('./timeline.js') : null);
  const MT = ALA.match || (isNode ? require('./match.js') : null);
  const TR = ALA.treatment || (isNode ? require('./treatment.js') : null);
  const VERSION = 'posttreat-2.4.0';
  // Review rule (Dec 18): an earlier-exam finding followed by words that may say it is gone now ("which is now completely
  // occluded", "no longer") is not decided: it is read as uncertain and sent to review.
  const GONE = /\b(?:occlu\w*|obliterat\w*|resolved|no\s+longer|not\s+(?:seen|visible|identified|evident|present)|disappeared|thrombosed|absent)\b/i;

  const POSTCAT = {
    complete: { label: 'Complete occlusion reported', def: 'The latest follow-up that reports on occlusion states complete occlusion (or no residual filling). Not proof of cure.' },
    residual: { label: 'Residual filling', def: 'The latest follow-up that reports on occlusion states residual, persistent or incomplete filling, or near-complete occlusion. Residual filling is not recurrence.' },
    recur: { label: 'Recanalization or recurrence', def: 'The latest follow-up that reports on occlusion states recanalization or recurrence.' },
    uncertain: { label: 'Uncertain or insufficient follow-up', def: 'No follow-up exam, follow-up exams that do not mention occlusion, hedged or conflicting wording, or exams whose timing is not known.' },
  };
  const EXTRA = { retreat: 'Retreatment', stable: 'Stable post-treatment findings' };
  const STATUS_LABEL = { complete: 'complete occlusion', near: 'near-complete occlusion', 'residual-neck': 'residual neck filling', 'residual-sac': 'residual sac (aneurysm) filling', residual: 'residual filling (part not stated)', persistent: 'persistent filling', incomplete: 'incomplete occlusion', recanal: 'recanalization', recur: 'recurrence', compaction: 'coil compaction', noRecur: 'no recurrence stated', uncertain: 'uncertain (hedged or limited)', conflict: 'conflicting (complete and filling both stated)' };
  const FILLING = new Set(['near', 'residual-neck', 'residual-sac', 'residual', 'persistent', 'incomplete']);

  // Occlusion wording, most specific first. A later rule never re-reads words an earlier rule took.
  const RAY = '(?:modified\\s+)?raymond(?:[- ]roy)?(?:\\s+(?:class|grade|score|occlusion\\s+classification))?\\s*';
  const OCC = [
    ['recanal', 'PT-RECANAL', /\brecanali[sz]\w*/gi],
    ['recur', 'PT-RECUR', /\brecurren(?:t|ce)\b|\brecurred\b|\bre-?growth\b|\bregrow\w*|\brecurring\b/gi],
    ['compaction', 'PT-COMPACTION', /\bcoil\s+(?:mass\s+)?compaction\b|\bcompaction\s+of\s+(?:the\s+)?coils?\b|\bcompacted\s+coils?\b/gi],
    ['near', 'PT-NEAR', /\bnear[- ](?:complete|total)(?:\s+(?:occlu\w*|obliterat\w*|exclu\w*|embolization))?|\b(?:almost|nearly)\s+(?:complete(?:ly)?\s+|total(?:ly)?\s+)?(?:occlu\w*|obliterat\w*|exclu\w*)|\b9[05]\s*%\s*(?:occlu\w*|obliterat\w*)/gi],
    ['residual-neck', 'PT-RESIDUAL-NECK', new RegExp(`\\b(?:residual|persistent|small|minimal|tiny)\\s+(?:\\w+\\s+){0,2}neck\\b|\\bneck\\s+(?:remnant|residual|filling|opacification)\\b|\\bresidual\\s+neck\\b|\\bdog[- ]?ears?\\b|\\b${RAY}(?:2|II)\\b`, 'gi')],
    ['residual-sac', 'PT-RESIDUAL-SAC', new RegExp(`\\b(?:residual|persistent)\\s+(?:\\w+\\s+){0,2}(?:sac|dome|aneurysm(?:al)?\\s+sac)\\b|\\b(?:sac|dome)\\s+(?:filling|opacification|remnant)\\b|\\b${RAY}(?:3a?|3b|III)\\b`, 'gi')],
    ['incomplete', 'PT-INCOMPLETE', /\bincomplete(?:ly)?\s+(?:occlu\w*|obliterat\w*|embolized|embolization|coiled|coiling|exclu\w*|treated)|\bpartial(?:ly)?\s+(?:occlu\w*|obliterat\w*|embolized|coiled|thrombos\w*|exclu\w*)|\bsubtotal(?:ly)?\s+(?:occlu\w*|obliterat\w*)/gi],
    ['persistent', 'PT-PERSISTENT', /\bpersistent\s+(?:\w+\s+){0,2}(?:filling|flow|opacification|perfusion|aneurysm)\b|\bcontinued\s+(?:filling|opacification)\b/gi],
    ['residual', 'PT-RESIDUAL', /\bresidual(?=\s+(?:or|and|nor)\s+(?:recurren\w*|regrowth|re-?growth|recanali[sz]\w*)\s+(?:filling|aneurysm|opacification|flow)\b)|\bresidual(?=\s*,\s*(?:no|nor)\s+(?:recurren\w*|regrowth|re-?growth|recanali[sz]\w*|filling)\b)|\bresidual(?=\s+(?:is\s+|was\s+)?(?:seen|identified|demonstrated|visuali[sz]ed|evident)\s*(?:[.;]|$))|\bresidual(?=\s+(?:and|or|nor)\s+no\s+(?:new\s+|recurrent\s+|definite\s+)?(?:aneurysm|recurren\w*|regrowth|filling)\b)|\bresidual\s+(?:\w+\s+){0,2}(?:aneurysm|filling|flow|opacification|contrast(?!\s+(?:extravasat\w*|enhanc\w*|stain\w*))|lumen|perfusion)\b|\b(?:aneurysm(?:al)?\s+)?remnant\b|\b(?:small|minimal|tiny|stable|unchanged)\s+residual\b|\bresidual(?=\s*(?:[.;]|$))|\bresidual(?=\s+(?:or|and|nor)\s+(?:recurren\w*|regrowth|re-?growth|filling|recanali[sz]\w*)\b(?!\s+(?:of\s+(?:the\s+)?)?(?:hemorrhage|haemorrhage|bleed\w*|infarct\w*|stroke|thrombus|thrombosis|ischemi\w*|tumou?r|mass|stenosis|disease|hematoma|haematoma|SAH|vasospasm|dissection|subdural|collection|hygroma|effusion|hydrocephalus|edema|oedema|infection|abscess|seizures?|symptoms?|headaches?)\b))/gi], // F7-5: vasospasm, dissection, subdural collection are not about filling; RRA-05: bare "No residual." and "No residual or recurrence."; FA-5: "no residual or recurrent filling", "no residual, no recurrence", "no residual seen", "no residual and no new aneurysm" (tried first, so the recurrence words stay free); FA-4: residual contrast extravasation or enhancement is not about filling 
    ['complete', 'PT-COMPLETE', new RegExp(`\\b(?:complete(?:ly)?|total(?:ly)?|full(?:y)?)\\s+(?:\\w+\\s+){0,1}(?:occlu\\w*|obliterat\\w*|exclu\\w*)|\\b(?:occlu\\w*|obliterat\\w*|exclu\\w*)\\s+(?:completely|totally|fully)\\b|\\b(?:is|remains|was|are|were|appears?|remain)\\s+(?:\\w+\\s+){0,1}(?:occluded|obliterated|excluded)\\b|\\b(?:sac|dome|aneurysm|neck)\\s+(?:is|was|are|remains?)\\s+no\\s+longer\\s+(?:opacif\\w*|fill\\w*|perfused|visuali[sz]ed)\\b|\\b${RAY}(?:1|I)\\b`, 'gi')], // RRA-05: "the sac is no longer opacified" 
  ];
  const NEG_BEFORE = /\b(?:no|not|without|negative\s+for|absence\s+of|absent|free\s+of|nor)\b(?:[\s,/-]+(?:\w+|or|and)){0,6}[\s,/-]*$/i;
  // a negation whose words reach the finding only through "change", "increase"... ("without change in the residual neck")
  // does not negate the finding
  // ALA4F2-10: "Not only is the aneurysm completely occluded, ..." is not a negation
  const negBefore = (pre) => { const m = pre.match(NEG_BEFORE); return !!m && !/\b(?:change[sd]?|increase[sd]?|difference|growth|enlarg\w*|progression|interval|size)\b/i.test(m[0]) && !/^not\s+only\b/i.test(m[0]); };
  const NEG_AFTER = /^[^.;]{0,30}?\b(?:(?:is|are|was|were)\s+)?(?:no\s+longer\s+(?:seen|visuali[sz]ed|present|identified|evident)|not\s+(?:seen|visuali[sz]ed|identified|present|evident|demonstrated|suspected|apparent|appreciated|detected|noted))\b/i; // suspected...noted added (ALA4F-02)
  // ALA4-07: "resolved" wording. An earlier finding that has resolved says no residual is stated now; it is not complete
  // occlusion unless complete occlusion is written (the project owner's default, Dec 17).
  const RESOLVED_BEFORE = /\b(?:resolved|resolution\s+of)\b(?:[\s,/-]+(?:\w+|or|and)){0,6}[\s,/-]*$/i;
  const RESOLVED_AFTER = /^[^.;]{0,90}?\b(?:(?:has|have)\s+(?:since\s+|now\s+)?)?resolved\b/i;
  // ALA4-07: a finding written for an earlier exam ("prior MRA showed residual neck filling", "... seen on the prior
  // MRA") is not this exam's finding, unless the clause also says how it is now ("unchanged", "persists", "again").
  const PRIOR_EXAM = '(?:prior|previous|earlier|preceding|last|initial)\\s+(?:\\w+\\s+){0,2}?(?:exam(?:ination)?|stud(?:y|ies)|mra|mri|mr|cta|ct|dsa|angiogra\\w*|arteriogra\\w*|imaging|scans?|follow[- ]?up)';
  const PRIOR_BEFORE = new RegExp(`\\b${PRIOR_EXAM}[\\s,]+(?:(?:which|that)\\s+)?(?:\\w+\\s+){0,1}(?:showed|demonstrated|revealed|described|noted|had|reported|depicted)\\b[^.;]*$`, 'i');
  const PRIOR_AFTER = new RegExp(`^[^.;]{0,40}?(?<!\\bas\\s+)(?<!\\bas\\s+(?:also|again|previously)\\s+)(?<!\\bas\\s+(?:was|were|is|are|had\\s+been|has\\s+been)\\s+(?:(?:also|again|previously)\\s+)?)\\b(?:seen|noted|described|demonstrated|present|shown|visible|identified)\\s+(?:on|in|at)\\s+(?:the\\s+)?${PRIOR_EXAM}\\b`, 'i');
  // ALA4F-01: "complete occlusion is not achieved", "complete occlusion was never seen"
  const COMPLETE_NEG_AFTER = /^\s*(?:of\s+(?:the\s+)?(?:\w+\s+){0,3})?(?:is|was|were|are|has|have|had)\s+(?:not|never)\s+(?:been\s+)?(?:yet\s+)?(?:achieved|obtained|attained|accomplished|seen|present|demonstrated|evident|identified|reached)\b/i;
  const NOW_WORDS = /\b(?:unchanged|stable|again|persist\w*|still|now|currently|remains?|increas\w*|decreas\w*|enlarg\w*|smaller|larger|similar|grow\w*)\b/i;
  const HEDGE = /\b(?:possibl[ey]|probabl[ey]|questionabl[ey]|may\s+(?:represent|be|have)|might|cannot\s+(?:be\s+)?(?:exclude|excluded|ruled\s+out)|can\s*not\s+(?:be\s+)?exclude\w*|not\s+excluded|suspect\w*|suspicious|suggest\w*|equivocal|indeterminate|likely|vs\.?|versus|concern(?:ing)?\s+for|uncertain|unclear|difficult\s+to\s+(?:assess|exclude|evaluate))\b|\?/i;
  // ALA4-02: a hedge written after the finding ("recurrence cannot be excluded", "residual filling may be present",
  // "small residual neck, questionable")
  const HEDGE_AFTER = /^(?:(?:(?:\s+(?:filling|flow|opacification|component|remnant))?\s*(?:of|in|at|within)\s+(?:the\s+)?(?:[\w-]+\s+){0,6}?(?:aneurysm\w*|sac|dome|neck|lesion)\b)?(?:(?!\b(?:no|not|without)\b|,\s*(?:and|but|while|whereas)\b)[^.;]){0,40}?|\s*,\s*(?:which\s+|this\s+|that\s+)?)\b(?:cannot\s+(?:be\s+)?(?:entirely\s+|completely\s+)?(?:excluded|ruled\s+out)|can\s*not\s+be\s+(?:entirely\s+|completely\s+)?excluded|(?:is|are)\s+not\s+(?:entirely\s+|completely\s+)?(?:excluded|ruled\s+out)|not\s+(?:entirely\s+|completely\s+)?excluded|(?:is|are|was|were)\s+(?:also\s+)?(?:possible|questionable|suspected|uncertain|equivocal|likely|probable|not\s+certain)|questionabl[ey]|possibl[ey]|probabl[ey]|suspected|may\s+be\s+(?:present|seen)|might\s+be\s+(?:present|seen)|versus|vs\.?|(?:may|might|could)\s+(?:represent|reflect|be\s+(?:due\s+to|related\s+to|artifact\w*))|(?:is|are)\s+(?:a\s+)?(?:consideration|considered|in\s+question)|a\s+consideration|equivocal|indeterminate|uncertain|not\s+(?:certain|definite)|(?:most\s+)?(?:likely|probably|possibly)\s+(?:(?:an?|related\s+to|due\s+to|secondary\s+to|from)\s+)?(?:\w+\s+){0,2}?artifact\w*|artifactual|(?:is|are|was|were)\s+not\s+(?:entirely\s+|definitely\s+|completely\s+)?(?:confirmed|certain)|cannot\s+be\s+(?:entirely\s+|definitely\s+)?(?:confirmed|verified|established)|can\s*not\s+be\s+(?:confirmed|verified)|not\s+(?:be\s+)?confirmed|(?:is\s+|are\s+)?difficult\s+to\s+(?:exclude|confirm|assess|evaluate)|(?:although|but|though|however)\s+(?:the\s+)?(?:assessment|evaluation)\s+is\s+limited|limited\s+(?:assessment|evaluation))(?![\w-])|^\s*\?/i; // F8 IA-4: the aneurysm's name may sit between ("recurrence of the coiled left MCA bifurcation aneurysm cannot be excluded"), and "not confirmed", "difficult to exclude", "although assessment is limited" // "likely artifactual" added (ALA4F2-07)
  const LIMITED = /\b(?:limited|obscured|degraded|difficult\s+to\s+(?:assess|evaluate)|not\s+(?:well\s+)?(?:assessed|evaluated|seen)|cannot\s+be\s+(?:assessed|evaluated))\b[^.;]{0,50}\b(?:artifact|coil|clip|stent|metal|streak|susceptibility|blooming)\w*|\b(?:artifact|streak|susceptibility|blooming)\w*\b[^.;]{0,40}\b(?:limit\w*|obscur\w*|preclud\w*|degrad\w*)/i;
  const PURPOSE = /\b(?:to\s+(?:assess|evaluate|exclude|rule\s+out|look\s+for|check\s+for)|for\s+(?:assessment|evaluation)\s+of|evaluat\w*\s+for|assess\w*\s+for|r\/o|rule\s+out|follow[- ]?up\s+of|surveillance\s+of|question\s+of|assessment\s+of|evaluation\s+of)\b(?:\s+\w+){0,6}\s*$/i;
  const CHANGE = [
    ['enlarged', /\b(?:enlarg\w*|increas\w*|larger|grow\w*|bigger|expan\w*|progress\w*)\b/i],
    ['decreased', /\b(?:decreas\w*|smaller|reduc\w*|regress\w*|diminish\w*)\b/i],
    ['stable', /\b(?:stable|unchanged|no\s+(?:significant\s+|interval\s+)*change|similar|not\s+changed|without\s+(?:interval\s+)?change)\b/i],
    ['new', /\bnew\b/i],
  ];
  const RETREAT_WORDS = /\bre-?treat\w*|\bre-?coil\w*|\bre-?embolization|\bre-?clip\w*|\badditional\s+(?:coil\w*|embolization|treatment)|\brepeat\s+(?:coil\w*|embolization|treatment|clipping|procedure)|\bfurther\s+(?:endovascular\s+)?(?:treatment|intervention|coil\w*|embolization)/i;
  // F8 IA-5: a finding or retreatment in an "if" / "should" clause ("If residual filling develops", "Should recurrence occur")
  // is hypothetical, not this exam's finding
  const CONDITIONAL = /\b(?:if(?!\s+any\b)|should|in\s+case|in\s+the\s+event|unless|whether)\b[^.;]*$/i;
  const RECOMMEND = /\b(?:recommend\w*|suggest\w*|consider\w*|advis\w*|may\s+benefit|would\s+benefit|candidate|warrant\w*|plan\w*|referr?\w*|discuss\w*)\b/i;
  const DEVICE = /\b(?:coil\w*|clip\w*|stent\w*|flow[- ]?divert\w*|pipeline|device|emboli[sz]\w*|procedur\w*|post-?(?:procedural|operative|treatment)|catheter\w*|access|puncture|craniotomy|treat\w*)\b/i;
  const OTHER = [
    ['stent-occluded', 'PT-STENT-OCCLUDED', 'stent occluded or thrombosed', /\b(?:stent|flow[- ]?divert\w*|pipeline|device)\w*\b[^.;]{0,40}\b(?:occlu(?:ded|sion)|thrombos\w*|thrombus)\b/i],
    ['in-stent-stenosis', 'PT-INSTENT-STENOSIS', 'in-stent stenosis or intimal hyperplasia', /\bin-?stent\s+(?:re-?)?stenosis\b|\bintimal\s+hyperplasia\b|\b(?:stent|device)\w*\b[^.;]{0,30}\bnarrow\w*/i],
    ['stent-patent', 'PT-STENT-PATENT', 'stent or flow diverter patent', /\b(?:stent|flow[- ]?divert\w*|pipeline|device)\w*\b[^.;]{0,40}\bpatent\b|\bpatent\s+(?:\w+\s+)?(?:stent|flow[- ]?diverter|pipeline|device)\b/i],
    ['device-position', 'PT-DEVICE-POSITION', 'device position stated', /\b(?:stent|flow[- ]?divert\w*|pipeline|device|coil\s+(?:mass|pack))\w*\b[^.;]{0,50}\b(?:in\s+(?:good|stable|expected|satisfactory|unchanged|appropriate)\s+position|well[- ]positioned|malappos\w*|migrat\w*|foreshorten\w*|kink\w*|displac\w*)/i],
    ['parent-occluded', 'PT-PARENT-OCCLUDED', 'parent vessel occluded or narrowed', /\bparent\s+(?:vessel|artery)\b[^.;]{0,40}\b(?:occlu(?:ded|sion)|thrombos\w*|sten\w*|narrow\w*)/i],
    ['parent-patent', 'PT-PARENT-PATENT', 'parent vessel patent', /\bparent\s+(?:vessel|artery)\b[^.;]{0,40}\bpatent\b|\bpatent\s+parent\s+(?:vessel|artery)\b/i],
    ['thrombus', 'PT-THROMBUS', 'thrombus', /\bthromb(?:us|i|osis|osed|oembol\w*)\b|\bclot\b/i],
    ['complication', 'PT-COMPLICATION', 'complication words beside treatment words', /\b(?:ha?emorrhag\w*|infarct\w*|ischemi\w*|dissection|perforation|rupture[ds]?|vasospasm|ha?ematoma|pseudoaneurysm|emboli\b|embolus)\b/i],
  ];

  const okSpan = (text, s, raw) => text.slice(s.start, s.end) === raw;

  // All findings in one report. Returns [{ kind, rule, raw, span, sentenceIdx, clause:{start,end}, negated, hedged,
  // change, section, mentions:[lesionId] , sentenceMentions:[lesionId] }].
  function readReport(text, x) {
    const out = []; if (!x || !x.sentences) return out;
    const lesIn = (a, b) => [...new Set((x.mentions || []).filter((m) => m.span.start >= a && m.span.end <= b && m.lesionId && m.status !== 'family' && m.status !== 'hypothetical').map((m) => m.lesionId))];
    for (const sen of x.sentences) {
      if (sen.section === 'history' || sen.section === 'comparison') continue;
      const senMents = lesIn(sen.start, sen.end);
      const prev = x.sentences[sen.idx - 1]; const prevMents = prev && prev.section === sen.section ? lesIn(prev.start, prev.end) : [];
      const recSection = sen.section === 'recommendation';
      const sclauses = TX.clauses(sen);
      for (const [ci, cl] of sclauses.entries()) {
        const ct = text.slice(cl.start, cl.end);
        // ALA4F-02: a hedge in a following ", which ..." clause ("residual filling, which may represent artifact") counts too;
        // F8 IA-4: so does ", although assessment is limited"
        const ncl = sclauses[ci + 1]; const relTail = ncl && /^\s*,?\s*(?:(?:which|that)\b|(?:although|though|but|however)\s+(?:the\s+)?(?:assessment|evaluation)\s+is\s+limited\b)/i.test(text.slice(ncl.start, ncl.end)) ? text.slice(ncl.start, ncl.end) : '';
        const cm = [...new Set((x.mentions || []).filter((m) => m.span.start >= cl.start && m.span.end <= cl.end && m.lesionId && m.status !== 'family' && m.status !== 'hypothetical').map((m) => m.lesionId))];
        const base = { sentenceIdx: sen.idx, clause: { start: cl.start, end: cl.end }, section: sen.section, mentions: cm, sentenceMentions: senMents, prevMentions: prevMents };
        // retreatment recommended (the only finding read in a recommendation section)
        const rw = ct.match(RETREAT_WORDS);
        const condSen = CONDITIONAL.test(text.slice(sen.start, cl.start)) || CONDITIONAL.test(ct.slice(0, rw ? rw.index : 0)); // F8 IA-5
        if (rw && !condSen && (recSection || RECOMMEND.test(ct)) && !negBefore(ct.slice(0, rw.index))) { const s = cl.start + rw.index; out.push(Object.assign({ kind: 'retreat-recommended', rule: 'PT-RETREAT-RECOMMENDED', raw: rw[0], span: { start: s, end: s + rw[0].length }, negated: false, hedged: false, change: '' }, base)); }
        if (recSection) continue;
        const taken = [];
        const free = (a, b) => !taken.some(([p, q]) => a < q && b > p);
        const occ = []; const limited = LIMITED.test(ct);
        // in a clause written as the procedure ("coiling of the recurrent aneurysm was performed"), "recurrent" and
        // "residual" name what was treated, not the result
        const doing = TR.PERFORMED.test(ct) || /\b(?:treatment|coil\w*|clip\w*|emboli[sz]\w*|retreatment)\s+(?:of|for)\s+(?:the\s+|a\s+)?(?:\w+\s+){0,3}(?:recurren\w*|residual|remnant)/i.test(ct);
        for (const [kind, rule, re] of OCC) {
          re.lastIndex = 0; let m; let priorUnclear = false;
          while ((m = re.exec(ct))) {
            const a = m.index, b = a + m[0].length; if (!free(a, b)) continue;
            // ALA4-02: "is not excluded" after a finding is a hedge, not "excluded from the circulation"
            if (kind === 'complete' && /\bnot\s+(?:be\s+)?excluded\b/i.test(m[0])) continue;
            taken.push([a, b]);
            const pre = ct.slice(0, a); const post = ct.slice(b);
            if (PURPOSE.test(pre)) continue; // "to assess for recurrence"
            if (CONDITIONAL.test(pre)) continue; // F8 IA-5: "If residual filling develops", "Should recurrence occur"
            if (doing && kind !== 'complete' && kind !== 'near' && kind !== 'incomplete') continue;
            // "complete occlusion of the parent artery" or "the stent is occluded" is not about the aneurysm sac
            if (kind === 'complete' && /\b(?:parent|vessel|stent|branch|flow[- ]?divert\w*|vein|sinus)\b/i.test(ct) && !/\b(?:aneurysm\w*|sac|dome|neck)\b/i.test(ct)) continue;
            const s = cl.start + a;
            // ALA4-07: earlier-exam and resolved wording about a filling or a recurrence is kept as a note, not this exam's finding
            const occKind = kind === 'complete' || kind === 'near' || kind === 'incomplete';
            if (FILLING.has(kind) || kind === 'recur' || kind === 'recanal' || kind === 'compaction' || occKind) {
              // ALA4F-08: the earlier exam can be named in an earlier clause of the sentence ("Compared to the prior MRA, which
              // demonstrated residual filling, ..."); occlusion words about an earlier exam are a note too.
              const senPre = text.slice(sen.start, s);
              const resolved = !occKind && (RESOLVED_BEFORE.test(pre) || RESOLVED_AFTER.test(post));
              const pm = senPre.match(PRIOR_BEFORE); const pTail = pm ? senPre.slice(pm.index).replace(/^[^]*?\b(?:showed|demonstrated|revealed|described|noted|had|reported|depicted)\b/i, '') : '';
              const priorBefore = !!pm && !NOW_WORDS.test(pTail) && !/,\s+(?:and\s+)?(?:there\s+(?:is|are|has\s+been)|but|however|whereas)\b|\b(?:but|however|whereas|currently|today|this\s+(?:exam|study))\b/i.test(pTail);
              // ALA4F2-06: ", the size of which is now larger" and a following ", which has increased" still speak of this finding
              const postNow = (priorBefore ? post.replace(/,\s+(?:the|this|there|it)\b(?![^,.;]*\bof\s+which\b)[^]*$/i, '') : post) + ' ' + relTail; // ALA4F-08: "..., which showed recurrence, the aneurysm is now ...": "now" is about the next finding
              const priorish = !resolved && (priorBefore || PRIOR_AFTER.test(post));
              const prior = priorish && !NOW_WORDS.test(postNow) && !NOW_WORDS.test(senPre.replace(PRIOR_BEFORE, ''));
              priorUnclear = priorish && !prior && GONE.test(postNow);
              if (resolved || prior) {
                out.push(Object.assign({ kind: resolved ? 'resolved' : 'prior-exam', rule: resolved ? 'PT-RESOLVED' : 'PT-PRIOR-EXAM', label: resolved ? `earlier ${STATUS_LABEL[kind]} described as resolved (not complete occlusion unless stated)` : `${STATUS_LABEL[kind]} described for an earlier exam`, raw: m[0], span: { start: s, end: s + m[0].length }, negated: false, hedged: false, change: '', about: kind }, base));
                continue;
              }
            }
            // ALA4-01: "is not occluded", "was never occluded": the negation sits inside the matched words
            const negated = negBefore(pre) || NEG_AFTER.test(post) || (kind === 'complete' && (/\b(?:not|never)\b/i.test(m[0]) || /\b(?:not|never|nor)\s+(?:\w+\s+){0,1}$/i.test(pre) || COMPLETE_NEG_AFTER.test(post)));
            const hedged = !negated && (limited || priorUnclear || HEDGE.test(pre.slice(-60)) || HEDGE_AFTER.test(post + relTail));
            occ.push(Object.assign({ kind, rule, raw: m[0], span: { start: s, end: s + m[0].length }, negated, hedged, change: '' }, base, priorUnclear ? { priorUnclear: true } : {}));
            priorUnclear = false;
          }
        }
        // "no residual (aneurysm) filling", "no residual aneurysm": complete occlusion stated
        for (const f of occ) {
          if (f.negated && (f.kind === 'residual' || f.kind === 'residual-sac' || f.kind === 'persistent')) { f.kind = 'complete'; f.rule = 'PT-NO-RESIDUAL'; f.negated = false; f.via = 'no residual filling stated'; }
          else if (f.negated && (f.kind === 'recur' || f.kind === 'recanal')) { f.kind = 'noRecur'; f.rule = 'PT-NO-RECUR'; f.negated = false; }
          else if (f.negated && f.kind === 'residual-neck') { f.kind = 'complete'; f.rule = 'PT-NO-RESIDUAL'; f.negated = false; f.via = 'no residual neck stated'; }
          else if (f.negated && f.kind === 'complete') { f.kind = 'incomplete'; f.rule = 'PT-NOT-COMPLETE'; f.negated = false; f.via = 'complete occlusion is negated'; }
        }
        // change of a residual: words in the same sentence
        for (const f of occ) {
          if (!(FILLING.has(f.kind) || f.kind === 'recur' || f.kind === 'recanal')) continue;
          const st = sen.text; for (const [k, re] of CHANGE) { if (re.test(st)) { f.change = k; break; } }
        }
        out.push(...occ.filter((f) => !f.negated)); // negated recurrence and residual were turned into statements above; other negated words say nothing
        if (limited) { const m = ct.match(LIMITED); const s = cl.start + m.index; out.push(Object.assign({ kind: 'uncertain', rule: 'PT-LIMITED', raw: m[0], span: { start: s, end: s + m[0].length }, negated: false, hedged: true, change: '' }, base)); }
        // other findings: only beside treatment or device words
        if (DEVICE.test(ct) || cm.length) {
          for (const [kind, rule, label, re] of OTHER) {
            const m = ct.match(re); if (!m) continue;
            if (kind === 'complication' && !DEVICE.test(ct)) continue;
            if (kind === 'thrombus' && taken.some(([p, q]) => m.index < q && m.index + m[0].length > p)) continue;
            const s = cl.start + m.index; const neg = negBefore(ct.slice(0, m.index));
            out.push(Object.assign({ kind, rule, label, raw: m[0], span: { start: s, end: s + m[0].length }, negated: neg, hedged: !neg && HEDGE.test(ct.slice(0, m.index).slice(-60)), change: '' }, base));
          }
        }
      }
    }
    return out;
  }

  // One exam's occlusion status from the findings tied to one aneurysm.
  function examStatus(fs) {
    const o = fs.filter((f) => f.kind in STATUS_LABEL && f.kind !== 'uncertain');
    const firm = o.filter((f) => !f.hedged);
    const has = (k) => firm.some((f) => f.kind === k);
    const fill = firm.filter((f) => FILLING.has(f.kind));
    if (has('recanal') || has('recur')) return { status: has('recanal') ? 'recanal' : 'recur', change: (firm.find((f) => f.kind === 'recur' || f.kind === 'recanal') || {}).change || '' };
    if (has('complete') && fill.length) return { status: 'conflict', change: '' };
    if (fill.length) {
      const order = ['residual-sac', 'incomplete', 'persistent', 'residual-neck', 'residual', 'near'];
      const k = order.find((z) => fill.some((f) => f.kind === z)); const chg = fill.map((f) => f.change).filter(Boolean);
      return { status: k, change: chg.includes('enlarged') ? 'enlarged' : chg.includes('new') ? 'new' : chg.includes('decreased') ? 'decreased' : chg.includes('stable') ? 'stable' : '' };
    }
    if (has('complete')) return { status: 'complete', change: '' };
    if (has('compaction')) return { status: 'compaction', change: '' };
    if (o.some((f) => f.hedged) || fs.some((f) => f.kind === 'uncertain')) return { status: 'uncertain', change: '' };
    if (has('noRecur')) return { status: 'noRecur', change: '' };
    return { status: '', change: '' };
  }
  const groupOf = (st) => (st === 'complete' ? 'complete' : FILLING.has(st) ? 'residual' : st === 'recur' || st === 'recanal' ? 'recur' : 'other');

  // Post-treatment result for one treated aneurysm.
  // P: { M, T, tracks (all of the patient), byId (extraction), reportsById, readings (Map reportId -> findings) }
  function assess(P) {
    const { M, T, byId, reportsById } = P;
    const B = T.boundary; const TS = T.treatmentSummary || {};
    const treatedTracks = M.tracks.filter((Q) => Q.boundary && Q.boundary.kind !== 'none');
    const obsOfTrack = new Map(T.obs.map((o) => [o.reportId, o]));
    const trackOfLesion = (reportId, lid) => { for (const Q of M.tracks) for (const o of Q.obs) if (o.reportId === reportId && o.lesionId === lid) return Q.trackId; return null; };
    const R = { version: VERSION, exams: [], immediate: [], followups: [], timingUnknown: [], notTied: [], latest: null, latestSilentAfter: [], category: '', categoryKey: '', categoryReason: '', stable: false, stableWhy: '', recurrenceEver: false, retreatment: TS.retreatment || 'none found', retreatmentDates: TS.retreatmentDates || [], retreatRecommended: [], other: [], sizes: [], newElsewhere: [], needsReview: [] };
    const episodes = (TS.procedureDates || []).slice();
    for (const e of M.exams) {
      const r = reportsById.get(e.reportId); const x = byId.get(e.reportId); if (!r || !x) continue;
      const all = P.readings.get(e.reportId) || readReport(r.text || '', x); P.readings.set(e.reportId, all);
      // tie findings to an aneurysm
      const reportTracks = [...new Set(M.observations.filter((o) => o.reportId === e.reportId && o.trackId).map((o) => o.trackId))];
      const mine = [];
      for (const f of all) {
        const ids = (l) => [...new Set(l.map((lid) => trackOfLesion(e.reportId, lid)).filter(Boolean))];
        let tied = '', how = '';
        const c = ids(f.mentions);
        if (c.length === 1) { tied = c[0]; how = 'aneurysm named in the clause'; }
        else if (c.length > 1) { tied = ''; how = 'several aneurysms named in the clause'; }
        else { const s = ids(f.sentenceMentions); if (s.length === 1) { tied = s[0]; how = 'aneurysm named in the sentence'; } else if (s.length > 1) how = 'several aneurysms named in the sentence';
          else if (ids(f.prevMentions || []).length === 1 && !(f.sentenceMentions || []).length) { tied = ids(f.prevMentions)[0]; how = 'no aneurysm named; the sentence before names one aneurysm'; f.noAneurysmWord = true; }
          else if (treatedTracks.length === 1 && reportTracks.every((q) => q === treatedTracks[0].trackId)) { tied = treatedTracks[0].trackId; how = 'no aneurysm named; the only treated aneurysm of this patient, and the report names no other'; f.noAneurysmWord = true; }
          else how = treatedTracks.length > 1 ? 'no aneurysm named, and this patient has several treated aneurysms' : 'no aneurysm named, and the report names another aneurysm'; }
        if (tied === T.trackId) mine.push(Object.assign({}, f, { how }));
        else if (!tied && (f.kind in STATUS_LABEL || f.kind === 'retreat-recommended') && treatedTracks.some((Q) => Q.trackId === T.trackId)) {
          if (!R.notTied.some((z) => z.reportId === e.reportId && z.span.start === f.span.start)) R.notTied.push({ reportId: e.reportId, date: e.date, kind: f.kind, rule: f.rule, raw: f.raw, span: f.span, why: how });
        }
      }
      const o = obsOfTrack.get(e.reportId);
      const ph = o ? { phase: o.phase, why: o.phaseWhy, reviewer: o.phaseReviewer || '' } : TL.phaseAt(T, e.date, e.reportId);
      if (o && o.phase === 'post') for (const m of o.current || []) R.sizes.push({ date: e.date, modality: e.modality, raw: m.raw, valuesMm: m.valuesMm, dimType: m.dimType, note: 'listed only; never compared and never used for pretreatment growth' });
      const st = examStatus(mine);
      const episode = episodes.filter((d) => d < e.date).length; // 0 = before or with an unknown date
      const ex = { reportId: e.reportId, date: e.date, examLabel: e.examLabel, modality: e.modality, phase: ph.phase, phaseWhy: ph.why, reviewer: ph.reviewer || '', status: st.status, statusLabel: st.status ? STATUS_LABEL[st.status] : 'not mentioned', change: st.change, findings: mine, episode, noAneurysmWord: mine.some((f) => f.noAneurysmWord) };
      if (ph.phase === 'pre') { if (mine.some((f) => f.kind in STATUS_LABEL)) R.needsReview.push(`${e.date}: post-treatment wording on an exam read as before treatment`); continue; }
      if (ph.phase === 'uncertain' && !mine.length) continue; // an exam of unknown timing with no post-treatment words adds nothing here
      R.exams.push(ex);
      if (ph.phase === 'treatment') R.immediate.push(ex);
      else if (ph.phase === 'post') R.followups.push(ex);
      else if (mine.length) R.timingUnknown.push(ex);
      for (const f of mine) {
        if (f.kind === 'retreat-recommended') R.retreatRecommended.push({ date: e.date, raw: f.raw, phase: ph.phase });
        else if (!(f.kind in STATUS_LABEL)) R.other.push({ date: e.date, phase: ph.phase, kind: f.kind, label: f.label, raw: f.raw, negated: f.negated, hedged: f.hedged, rule: f.rule });
      }
    }
    // latest status: the latest follow-up in the latest treatment episode that reports one
    const lastEp = R.followups.length ? Math.max(...R.followups.map((q) => q.episode)) : 0;
    const epFollow = R.followups.filter((q) => q.episode === lastEp);
    const reporting = epFollow.filter((q) => q.status && q.status !== 'noRecur');
    const L = reporting[reporting.length - 1] || null;
    R.latest = L ? { date: L.date, status: L.status, statusLabel: L.statusLabel, change: L.change, reportId: L.reportId } : null;
    if (L) R.latestSilentAfter = epFollow.filter((q) => q.date > L.date && !q.status).map((q) => q.date);
    R.recurrenceEver = R.followups.some((q) => q.status === 'recur' || q.status === 'recanal');
    // stable: the same status on two follow-ups in a row (same episode), or a residual stated stable
    for (let i = 1; i < reporting.length; i++) { const a = reporting[i - 1], b = reporting[i]; if (groupOf(a.status) === groupOf(b.status) && groupOf(a.status) !== 'other' && !(b.change === 'enlarged' || b.change === 'new')) { R.stable = true; R.stableWhy = `${a.statusLabel} on ${a.date} and ${b.statusLabel} on ${b.date}`; } }
    if (L && FILLING.has(L.status) && L.change === 'stable') { R.stable = true; R.stableWhy = R.stableWhy || `${L.statusLabel} stated stable on ${L.date}`; }
    if (L && (L.status === 'recur' || L.status === 'recanal' || L.change === 'enlarged' || L.change === 'new')) { R.stable = false; R.stableWhy = ''; }
    // category
    let key = 'uncertain', why = '';
    if (!R.exams.length || (!R.followups.length && !R.timingUnknown.length)) why = R.immediate.length ? `no follow-up exam after the treatment (immediate result: ${R.immediate.map((q) => q.statusLabel).join(', ')})` : 'no follow-up exam after the treatment';
    else if (!R.followups.length) why = `the exams with post-treatment words have no known timing (${R.timingUnknown.map((q) => q.date).join(', ')})`;
    else if (!L) why = epFollow.some((q) => q.status === 'noRecur') ? 'follow-up states no recurrence but does not state the occlusion' : epFollow.some((q) => q.status === 'uncertain' || q.status === 'conflict') ? 'follow-up wording is hedged, limited or conflicting' : 'follow-up exams do not mention occlusion (missing, not complete occlusion)';
    else if (L.status === 'conflict' || L.status === 'uncertain' || L.status === 'compaction') why = `latest follow-up (${L.date}): ${L.statusLabel}`;
    else { key = groupOf(L.status); why = `latest follow-up reporting occlusion (${L.date}): ${L.statusLabel}${L.change ? ', ' + L.change : ''}`; }
    if (key === 'other') { key = 'uncertain'; }
    if (R.latestSilentAfter.length && key !== 'uncertain') why += `; later follow-up(s) on ${R.latestSilentAfter.join(', ')} do not mention occlusion`;
    R.category = POSTCAT[key].label; R.categoryKey = key; R.categoryReason = why;
    // new aneurysm elsewhere after treatment: noted, never recurrence
    const after = B.kind === 'known' ? B.date : B.wordsBound || '';
    if (after) for (const Q of M.tracks) if (Q !== T && Q.firstDate > after && MT.compareLoc(Q.location, T.location).verdict === 'different') R.newElsewhere.push({ trackId: Q.trackId, label: Q.label, firstDate: Q.firstDate, note: 'a different aneurysm first described after this treatment; not recurrence' });
    // review
    if (R.timingUnknown.length) R.needsReview.push(`${R.timingUnknown.length} exam(s) with post-treatment words whose timing relative to the treatment is not known: ${R.timingUnknown.map((q) => q.date).join(', ')}`);
    if (R.followups.some((q) => q.status === 'conflict')) R.needsReview.push('complete occlusion and filling both stated on one follow-up');
    if (R.followups.some((q) => q.status === 'uncertain')) R.needsReview.push('hedged or artifact-limited wording about occlusion');
    if (R.followups.concat(R.immediate).some((q) => (q.findings || []).some((f) => f.priorUnclear))) R.needsReview.push('an earlier-exam finding followed by words that may say it is gone now: not decided');
    if (R.followups.some((q) => q.status === 'compaction')) R.needsReview.push('coil compaction stated without filling words');
    if (R.followups.some((q) => q.noAneurysmWord)) R.needsReview.push('post-treatment words that name no aneurysm were tied to this aneurysm (the aneurysm in the sentence before, or the only treated aneurysm)');
    if (R.followups.some((q) => q.change === 'enlarged' && FILLING.has(q.status))) R.needsReview.push('a residual described as larger (residual enlargement is kept as residual, not called recurrence)');
    if (R.notTied.length) R.needsReview.push(`${R.notTied.length} post-treatment finding(s) not tied to one aneurysm`);
    if (R.retreatment === 'words only') R.needsReview.push('retreatment words with no second treatment date');
    if (R.retreatRecommended.length) R.needsReview.push('retreatment recommended');
    if (R.other.some((q) => !q.negated && /occluded|stenosis|complication|thrombus/.test(q.kind))) R.needsReview.push('device, parent vessel, thrombus or complication finding');
    for (const z of B.review || []) R.needsReview.push(z);
    return R;
  }

  function summarize(patients) {
    const S = { treated: 0, byPostCategory: {}, retreatment: 0, retreatmentWordsOnly: 0, stable: 0, recurrenceEver: 0, withFollowup: 0, byType: {}, byGroup: {}, needsReview: 0 };
    for (const k of Object.keys(POSTCAT)) S.byPostCategory[POSTCAT[k].label] = 0;
    for (const p of patients) for (const a of p.aneurysms) {
      if (!a.posttreatment) continue; const R = a.posttreatment; S.treated++;
      S.byPostCategory[R.category]++;
      if (R.retreatment === 'performed' || R.retreatment === 'staged') S.retreatment++; else if (R.retreatment === 'words only') S.retreatmentWordsOnly++;
      if (R.stable) S.stable++; if (R.recurrenceEver) S.recurrenceEver++; if (R.followups.length) S.withFollowup++;
      const t = a.treatmentSummary ? a.treatmentSummary.typeLabel || 'not stated' : 'not stated'; S.byType[t] = (S.byType[t] || 0) + 1;
      const g = a.treatmentSummary ? a.treatmentSummary.group || 'not stated' : 'not stated'; S.byGroup[g] = (S.byGroup[g] || 0) + 1;
      if (R.needsReview.length) S.needsReview++;
    }
    return S;
  }

  const api = { VERSION, POSTCAT, EXTRA, STATUS_LABEL, readReport, examStatus, assess, summarize, okSpan };
  ALA.posttreat = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
