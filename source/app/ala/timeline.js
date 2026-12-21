/* ALA treatment boundary (Phase 3): which of an aneurysm's exams are before treatment, after it, or not known.
   Phase 3 reads only WHETHER the report words say an aneurysm was treated (coiled, clipped, stented, flow diverter,
   embolized, residual or recurrent filling...). It does not name the treatment type, stage or retreatment: that is
   Phase 4. A treatment can also come in as an event (later from the optional procedures table, D5) with a date or
   with no date.
   Rules (spec 5.1):
   - Known treatment date D (first known date for that aneurysm): exams before D are pre-treatment, exams after D are
     post-treatment, an exam on D is "not known" (order on that day is not known).
   - Treatment shown only by report words, date unknown: the first exam whose words show treatment, and every later
     exam, are post-treatment. Exams before it are NOT given a phase: the treatment happened at some unknown time
     before that report, so they wait for review (a procedure date or a reviewer's phase decision).
   - Treatment words that may concern this aneurysm but are not tied to it (no aneurysm named, several aneurysms in the
     clause, an uncertain match, or "prior to treatment" wording whose timing is unclear): exams from that report on
     that would otherwise be pre-treatment become "not known".
   - No treatment found: every exam is pre-treatment, and the aneurysm's treatment status is "none found in these
     reports", never "untreated".
   Planned or recommended treatment is never treatment. Reviewer phase decisions (with initials) are kept beside the
   machine phase and used as the effective phase. Post-treatment sizes are never passed to the growth comparison.
   Phase 4 (timeline-1.2.0) adds, through treatment.js: the type of every treatment record; a report written as the
   procedure itself (not a CTA or MRA) gives a dated treatment on its exam date, and that exam's description of the
   treated aneurysm is the "treatment exam"; a full date written beside history wording gives a dated treatment that is
   flagged for review; attempted, aborted or hedged treatment words are "may concern", never treatment; treatment-table
   rows carry their type; planned and other notes carry the aneurysm they name. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const TX = ALA.text || (isNode ? require('./text.js') : null);
  const MT = ALA.match || (isNode ? require('./match.js') : null);
  const TR = ALA.treatment || (isNode ? require('./treatment.js') : null);
  const VERSION = 'timeline-2.5.0';

  // Words that show treatment in a clause that names an aneurysm.
  const TX_WORDS = /\b(?:coil(?:s|ed|ing)?|clip(?:s|ped|ping)?|stent(?:s|ed|ing)?|stent-assisted|flow[- ]?diver(?:t(?:er|ers|ing|ed)|sions?)|pipeline|embolized|embolised|embolization|wrapped|trapped|WEB\s+(?:device|embolization)|woven\s+endobridge|intrasaccular\s+(?:device|flow\s+disrupt\w*)|endovascular(?:ly)?\s+(?:treated|repaired|treatment|therapy|repair)|surgically\s+(?:treated|repaired)|treated|repaired|craniotomy)\b/i;
  // Words that show aneurysm treatment in a clause with no aneurysm word ("Coil mass noted.", "Clip artifact.")
  const TX_ALONE = /\b(?:coil(?:s|ed|ing)?|aneurysm\s+clips?|clip\s+artifacts?|clipped|clipping|flow[- ]?diver(?:t(?:er|ers)|sions?)|pipeline\s+(?:embolization\s+)?device|stent-assisted|surgical\s+clips?|emboli[sz](?:ation|ed)|endovascular\s+(?:treatment|therapy|repair|embolization|coiling)|WEB\s+(?:device|embolization)|woven\s+endobridge|intrasaccular\s+device)\b/i; // NF-1: "flow diversion" added; FA-3: surgical clips, embolization, endovascular treatment, WEB device
  const OTHER_TARGET = /\b(?:AVM|arteriovenous|fistula|dural|tumou?r|meningioma|venous|vein|sinus|coronary|aort\w*|carotid\s+(?:bulb|bifurcation|endarterectomy|stent\w*)|stenos\w*|stenotic|angioplast\w*|cervical|spinal|abdom\w*|biliary|cholecyst\w*|varic\w*|thrombectom\w*|atheroscler\w*|atheromatous|ICAD|stent-?grafts?|middle\s+meningeal|MMA|subdural|epistaxis|fibroids?|uter\w*|(?:acute|ischemic)\s+(?:ischemic\s+)?stroke)\b/i; // FA-2: thrombectomy, atherosclerosis, stent-graft; FA-3: MMA embolization for subdural
  // Planned or proposed treatment: not treatment.
  // F7-3 (the project owner chose "Fix all" after the six fixes audit, Dec 18): stents for another disease named in the sentence
  // ("stent placed for vasospasm", "Wingspan stenting", "stent for a dissection"). Tested on the sentence with its
  // negations blanked, so "no vasospasm after coiling" does not count. "Dissecting aneurysm" is an aneurysm.
  const OTHER_DISEASE = /\b(?:vasospasm|dissections?(?!\s+aneurysm)|wingspan|intracranial\s+atheroscler\w*)\b/i;
  const PLAN = /\b(?:plan(?:s|ned|ning)?|schedul\w*|recommend\w*|consider\w*|candidate|referr\w*|refer|discuss\w*|options?|will\s+(?:undergo|be)|to\s+undergo|for\s+(?:possible|potential|planned|elective|future)|pending|await\w*|evaluat\w*\s+for|amenable|suitable|feasib\w*|could\s+be|may\s+be\s+(?:treated|coiled|clipped)|to\s+be\s+(?:treated|coiled|clipped|embolized|stented|repaired)|(?:coil\w*|clip\w*|treatment|emboli[sz]\w*|stent\w*|surgery|intervention|repair|diversion)\s+(?:\w+\s+){0,3}if\b|\bif\s+(?:\w+\s+){0,4}(?:grow\w*|enlarg\w*|increas\w*|progress\w*|ruptur\w*|symptomatic|chang\w*)|to\s+follow|next\s+(?:week|month|year|step)|wait(?:ing)?[- ]?list|talk(?:ed|s)?\s+about|counsel\w*|prefer(?:red|s)?|favou?red|tomorrow|(?:at\s+a\s+)?later\s+date|offer\w*|consult\w*|regarding\s+(?:\w+\s+){0,2}(?:treatment|coil(?!\s+(?:mass|pack|artifacts?|ball|loops?))\w*|clip(?!\s+artifact)\w*|emboli[sz]\w*|stent\w*|flow|intervention|surgery|repair|management|options?)|requir\w*|warrant\w*|(?<!\bas\s)indicated|propos\w*|intend\w*|upcoming|booked|anticipat\w*|needs?\s+(?:\w+\s+){0,2}(?:treatment|coil\w*|clip\w*|emboli[sz]\w*|stent\w*|repair|intervention|surgery)|may\s+(?:require|need|benefit|undergo|warrant|be\s+(?:a\s+)?(?:candidate|amenable|suitable|treated|coiled|clipped|stented|embolized))|could\s+(?:undergo|require|need|benefit))\b/i; // "to be coiled" added (ALA4-04); offered, consulted, regarding, may require... added (RRA-01); FA-6: "if" and "regarding" only beside treatment, not "as indicated"; "to follow", "next week", "at a later date" (a plan written in a procedure report)
  // RRA-02: a stent named in or beside a vessel ("distal to the left carotid stent", "the stented left ICA segment",
  // "stent in the left vertebral artery") may be a stent for another disease, not for the aneurysm: review. Words for the
  // aneurysm itself ("stent-assisted", "stent across the aneurysm neck") are not matched.
  const VESSEL = '(?:ICA|carotid|vertebral|basilar|VA|CCA|ECA|MCA|ACA|PCA|artery|arteries|segment|vessel|M1|A1|P1|V4)';
  const STENT_VESSEL = new RegExp(`\\b${VESSEL}\\s+stent(?:s|ed|ing)?\\b(?!-)|\\bstent(?:s|ed)?\\s+(?:(?:in|within|of|into)\\s+)?(?:the\\s+)?(?:(?:left|right|L|R|proximal|distal|cervical|intracranial|petrous|cavernous|supraclinoid|internal|external|common|carotid|vertebral|basilar|ICA)\\s+){0,4}${VESSEL}\\b`, 'i');
  // RRA-04: "not retreated", "no further retreatment": a negation about retreatment, not about the first treatment
  const RETREAT_NEG = /\b(?:not|never)\s+(?:yet\s+)?(?:been\s+)?re-?(?:treated|coiled|clipped|embolized|embolised)\b|\b(?:no|without)\s+(?:(?:further|interval|subsequent|need\s+for|additional)\s+)*re-?(?:treatment|coiling|clipping|embolization)\b/gi;
  // FA-6: "not indicated", "has not required retreatment", "no further intervention required": a negated need is not a plan
  // and not a negation of the treatment, so it is blanked before the plan and negation checks.
  const NEG_PLAN = /\b(?:no|not|never|without)\s+(?:\w+\s+){0,3}?(?:requir\w*|indicated|needed|necessary)\b/gi;
  // FA-1 (the project owner chose "Fix all 6", Dec 18): a sentence counts as treated only when its words show the treatment already
  // happened: a history or procedure reading from treatment.js (status post, prior, a written date, a device seen,
  // performed in this report), or a past-tense treatment verb, "underwent", "had", "after/following/since" treatment,
  // or treatment hardware in or with the aneurysm. A treatment noun alone ("coiling to follow", "the patient prefers
  // clipping") goes to review.
  const DONE = /\b(?:coiled|clipped|embolized|embolised|stented|treated|repaired|secured|wrapped|trapped|occluded|underwent|undergone|had|placed|deployed|performed|implanted)\b|\b(?:after|following|since)\s+(?:the\s+|a\s+|an\s+)?(?:\w+\s+){0,2}(?:coil\w*|clip\w*|emboli[sz]\w*|stent\w*|treatment|repair|flow[- ]?diver\w*|pipeline|craniotomy|surgery|procedure)|\b(?:with|containing|contains)\s+(?:an?\s+|the\s+)?(?:\w+[\s-]+){0,2}(?:coils|clips?|coil\s+mass|stent|pipeline(?:\s+device)?|flow[- ]?diverter|device)\b|\bpost-?(?:coil\w*|clip\w*|emboli[sz]\w*|treatment|procedur\w*|operative|surgical|craniotomy)\b|\binterval\s+(?:\w+[\s-]+){0,2}?(?:coil\w*|clip\w*|emboli[sz]\w*|stent\w*|treatment|repair|flow[- ]?diver\w*|pipeline|placement|surgery|craniotomy)|\b(?:clips?|coils?|coil\s+mass|stent|pipeline(?:\s+device)?|flow[- ]?diverter|WEB\s+device)\s+(?:is\s+|are\s+)?(?:at|across|in|within|on|spanning|bridging|along)\s+(?:the\s+)?(?:\w+[\s-]+){0,5}?(?:aneurysm|neck|sac|dome)\b/i; // "interval coiling" (since the last exam) and hardware at the aneurysm ("clip at the left MCA aneurysm") count too
  // F7-3: "treated" about something else is not a treatment word: "treated conservatively", "treated medically",
  // "treated with observation", "treated hypertension" (a word after "treated" that is not followed by "aneurysm").
  const TREATED_OTHER = /\btreated\s+(?:(?:conservatively|medically|non-?operatively|non-?surgically|expectantly|symptomatically|with\s+(?:observation|medications?|medical\s+\w+|anti\w+|aspirin|statins?|steroids?|analgesi\w*))\b|(?!(?:with|by|in|using|on|at|via|for|and|or|previously|prior|endovascular\w*|surgical\w*|successfully|uneventfully|the|a|an|aneurysm\w*|lesions?|sac|dome)\b)[a-z]+\b(?!(?:\s+[\w-]+){0,4}\s+aneurysm))/gi;
  // F7-1 (the project owner chose "Fix all" after the six fixes audit, Dec 18): the sign that the treatment already happened must be
  // tied to the treatment word: in the clause that holds it (and a short clause just before, like "In 2016,"), within a
  // few words. A history word, date or verb elsewhere in the sentence ("enlarging since 2018; coiling is the next step",
  // "status post left MCA stroke, coiling now favored", "had a long talk about clipping") no longer counts.
  const TXN = '(?:coil\\w*|clip\\w*|emboli[sz]\\w*|stent\\w*|treatment|repair|flow[- ]?diver\\w*|pipeline(?:\\s+device)?|device|WEB|craniotomy|surgery|procedure|therapy)';
  const PAST_WORD = /^(?:coil-?embolized|coiled|clipped|embolized|embolised|stented|treated|repaired|secured|wrapped|trapped|occluded|(?:endovascularly|surgically)\s+(?:treated|repaired))$/i;
  const DONE_NEAR = new RegExp([
    `\\b(?:underwent|undergone|undergoing\\s+prior)\\s+(?:\\w+[\\s-]+){0,3}?${TXN}`,
    `\\bhad\\s+(?:(?:a|an|the|prior|previous|earlier|successful|uncomplicated)\\s+)?(?:[\\w-]+\\s+)?${TXN}`,
    `${TXN}\\s+(?:\\w+\\s+){0,3}?(?:(?:was|were|has\\s+been|have\\s+been)\\s+)?(?:placed|deployed|implanted|performed|completed|done|accomplished|achieved)\\b`,
    `\\b(?:placed|deployed|implanted|performed|completed)\\s+(?:an?\\s+|the\\s+)?(?:\\w+\\s+){0,1}${TXN}`,
    `\\b(?:after|following|since)\\s+(?:the\\s+|a\\s+|an\\s+)?(?:\\w+\\s+){0,2}${TXN}`,
    `\\b(?:with|containing|contains)\\s+(?:an?\\s+|the\\s+)?(?:\\w+[\\s-]+){0,2}(?:coils|clips?|coil\\s+mass|stent|pipeline(?:\\s+device)?|flow[- ]?diverter|device)\\b`,
    `\\bpost-?(?:coil\\w*|clip\\w*|emboli[sz]\\w*|treatment|procedur\\w*|operative|surgical|craniotomy)\\b`,
    `\\binterval\\s+(?:\\w+[\\s-]+){0,2}?(?:coil\\w*|clip\\w*|emboli[sz]\\w*|stent\\w*|treatment|repair|flow[- ]?diver\\w*|pipeline|placement|surgery|craniotomy)`,
    `\\b(?:clips?|coils?|coil\\s+mass|stent|pipeline(?:\\s+device)?|flow[- ]?diverter|WEB\\s+device)\\s+(?:is\\s+|are\\s+)?(?:at|across|in|within|on|spanning|bridging|along)\\s+(?:the\\s+)?(?:\\w+[\\s-]+){0,5}?(?:aneurysm|neck|sac|dome)\\b`,
    `\\bin\\s+the\\s+past\\b`,
  ].join('|'), 'i');
  // the clause around a treatment word: split at , ; : and " but ", plus the clause just before when it is 3 words or fewer
  function clauseAround(st, at, len) {
    const cut = /[,;:]|\s-\s|\bbut\b/g; const marks = [0]; let q; while ((q = cut.exec(st))) { marks.push(q.index, q.index + q[0].length); } marks.push(st.length);
    let s0 = 0, e0 = st.length, prev = 0;
    for (let i = 1; i < marks.length - 1; i += 2) { if (marks[i] <= at) { prev = s0; s0 = marks[i + 1]; } else { e0 = marks[i]; break; } }
    if (s0 > 0) { const pc = st.slice(prev, s0).replace(/[,;:]|\s-\s|\bbut\b/g, ' ').trim(); if (pc && pc.split(/\s+/).length <= 3) s0 = prev; }
    // at most 8 words on each side of the word
    const before = st.slice(s0, at).split(/(?=\s)/); const after = st.slice(at + len, e0).split(/(?=\s)/);
    const b = before.slice(Math.max(0, before.length - 9)).join(''); const a = after.slice(0, 9).join('');
    return { text: b + st.slice(at, at + len) + a, at: b.length };
  }
  // Stated untreated.
  // ALA4F2-04: adverbs ("surgically", "endovascularly", "formally", "prior") and every treatment verb ("embolized",
  // "stented", "repaired", "secured"), as in the aneurysm-word check of entities.js.
  const NT_ADV = '(?:(?:previously|ever|already|yet|prior|formally|surgically|endovascularly)\\s+(?:(?:or|and)\\s+)?){0,3}'; // "never been endovascularly or surgically treated" (review-rule round)
  const NT_VERB = '(?:treated|coiled|clipped|embolized|embolised|stented|repaired|secured|wrapped|trapped)';
  const NT_LIST = `(?:\\s*,?\\s*(?:or|and|nor)\\s+${NT_ADV}${NT_VERB})*`; // F8 IA-1: "never clipped or coiled"
  const NOT_TREATED = new RegExp(`\\b(?:untreated|not\\s+(?:yet\\s+)?(?:been\\s+)?${NT_ADV}${NT_VERB}${NT_LIST}|never\\s+(?:been\\s+)?${NT_ADV}${NT_VERB}${NT_LIST}|no\\s+(?:prior|previous)\\s+(?:treatment|intervention|coil\\w*|clip\\w*|surgery)|without\\s+(?:prior\\s+)?(?:treatment|intervention))\\b`, 'i');
  // "prior to coiling", "pre-treatment CTA": treatment is named but whether it has happened yet is not clear.
  const TIMING_UNCLEAR = /\b(?:prior\s+to|before|pre-?)\s*(?:the\s+)?(?:coil\w*|clip\w*|treatment|embolization|procedure|intervention|surgery|stent\w*)\b/i;
  const SKIP_STATUS = new Set(['negated', 'family', 'hypothetical', 'recommendation']);
  // Treatment words that are negated: "No evidence of prior coiling or clipping", "No coil or clip artifact",
  // "without prior treatment" (ALA3-06). Only these words may stand between the negation and the treatment word, so
  // "no residual filling of the coiled aneurysm" stays treatment.
  // F8 IA-1: a device noun may follow each word, and the list may run on ("no coil mass or clip artifact", "no coil, clip or stent")
  const NEG_DEV = '(?:coil|clip|stent|flow[- ]?diver[st]|pipeline|emboli[sz]|treatment|intervention|surgery|craniotomy)\\w*(?:\\s+(?:mass(?:es)?|artifacts?|artefacts?|packs?|material|devices?|balls?|constructs?))?';
  const NEG_TX = new RegExp(`\\b(?:no|without|negative\\s+for|absence\\s+of|free\\s+of)\\s+(?:(?:evidence|signs?|findings?|history|of|for|prior|previous|any|surgical|endovascular|aneurysm|aneurysmal|intracranial|metallic|postoperative|post-?procedural)\\s+){0,5}${NEG_DEV}(?:\\s*(?:,\\s*(?:(?:or|and|nor)\\s+)?|(?:or|and|\\/|nor)\\s+)(?:(?:prior|previous|surgical|endovascular|metallic|aneurysm(?:al)?)\\s+){0,2}${NEG_DEV})*`, 'gid');
  // A family member's treatment is not this patient's (ALA3-06).
  const FAMILY = /\b(?:family\s+history|FHx?|(?:mother|father|sister|brother|sibling|parent|aunt|uncle|cousin|grand(?:mother|father|parent)|relative|daughter|son|twin)s?(?:'s)?)\b/i;
  // Event sides written as words are turned into the reader's codes (ALA3-07).
  const SIDE_CODE = { r: 'R', rt: 'R', right: 'R', l: 'L', lt: 'L', left: 'L', bilateral: 'bilateral', both: 'bilateral', midline: 'midline', '': 'unknown', unknown: 'unknown' };
  const ARTERY_CANON = {}; for (const a of ['ACA', 'ACOM', 'AICA', 'Basilar', 'ICA', 'MCA', 'PCA', 'PICA', 'SCA', 'VBJ', 'Vertebral', 'Carotid (neck)']) ARTERY_CANON[a.toUpperCase()] = a;
  function normLoc(loc) {
    if (!loc || typeof loc !== 'object') return loc;
    const out = Object.assign({}, loc); const k = String(loc.side == null ? '' : loc.side).trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(SIDE_CODE, k)) out.side = SIDE_CODE[k];
    // artery names are matched case-insensitively against the reader's own spellings ("Basilar", "Vertebral"), so a
    // procedures-table location read as "Basilar" is not turned into "BASILAR" and missed (Phase 4)
    if (typeof out.artery === 'string') { const u = out.artery.trim().toUpperCase(); out.artery = ARTERY_CANON[u] || u; }
    for (const f of ['segment', 'branch']) if (out[f] == null) out[f] = '';
    return out;
  }

  // Treatment wording in one report. Returns [{ kind: 'treated' | 'maybe' | 'planned' | 'stated-untreated' | 'negated' |
  // 'family', lesionId|null, location|null, rule, raw, span, sentenceIdx, why, review? }]. The array also carries `gates`:
  // a Map from sentence index to that sentence's decision, used for the aneurysm words kept by the Phase 2 reader.
  //
  // Review rule (the project owner's choice, Dec 18; replaces the phrase-by-phrase rules ALA4-05, ALA4F-05/06, ALA4F2-02/03/05/09 and
  // Q3): treatment is decided from report words only for a clear, simple sentence. That is one sentence that names one
  // aneurysm (or none), with affirmative treatment words, and with no negation, planned, hypothetical, attempted, failed,
  // hedged or unclear-timing wording and no other treatment target. Every other sentence with treatment words goes to
  // review with its span and a reason, and is never decided automatically:
  //   - "maybe" (review): the treatment may have happened but is not decided; exams from that report on lose their
  //     pre-treatment phase until a reviewer decides.
  //   - "planned" (review): planned, proposed or hypothetical treatment with no past-treatment words; flagged for review,
  //     no treatment is counted and no phase changes, since a plan is not treatment.
  // A sentence whose only treatment words are negated in a recognised way ("not treated", "never been coiled", "no prior
  // coiling") stays a note: it changes nothing, because "no treatment found" is already the default.
  const NEG_ANY = /\b(?:no|not|never|without|neither|nor|unable|cannot|failed|unsuccessful|aborted|abandoned|deferred|declined|refused)\b|n't\b/i;
  // negations about something other than the treatment: "no residual filling", "without change", "not well seen",
  // "no longer seen", "without contrast", "not only"
  const NEG_BENIGN = new RegExp([
    String.raw`\b(?:no|not|never|without)\s+(?:(?:evidence|signs?|definite|definitive|significant|appreciable|interval|new|further|visible|measurable|detectable|residual|apparent|obvious|convincing|other|additional|acute|of|any|for|a|an|the)\s+){0,5}(?:residual|recurren\w*|filling|opacification|neck|remnant|regrowth|re-?growth|compaction|change\w*|enlargement|growth|increase|hemorrhage|haemorrhage|bleed\w*|complication\w*|stenosis|thrombus|thrombosis|infarct\w*|ischemi\w*|vasospasm|mass\s+effect|edema|oedema|hydrocephalus|abnormalit\w*|findings?|process|pathology|occlusion|LVO|aneurysms?\s+(?:filling|recurrence))\b`,
    String.raw`\bno\s+longer\s+(?:seen|visible|visualized|identified|evident|present|demonstrated|fill\w*|opacif\w*)\b`,
    String.raw`\bnot\s+(?:well\s+|fully\s+|adequately\s+|optimally\s+|clearly\s+)?(?:seen|visualized|visualised|evaluated|assessed|characteri[sz]ed|imaged|included|delineated)\b`,
    String.raw`\bwithout\s+(?:IV\s+|intravenous\s+)?contrast\b`,
    String.raw`\bnot\s+only\b`,
  ].join('|'), 'gi');
  const HYPO = /\b(?:would|should|might|whether|unless|in\s+case)\b/i;
  // F8 IA-5: retreatment in an "if" sentence ("If residual filling develops, retreatment ... may be needed") is not retreatment
  const IF_WORDS = /\b(?:if(?!\s+any\b)|in\s+case|in\s+the\s+event|unless|should)\b/i;
  const SEVERAL_WORD = /\b(?:bilateral|both|multiple|several)\b/i;
  const blank = (str, re) => str.replace(re, (z) => ' '.repeat(z.length));
  // the aneurysms a sentence names (countable mentions that are not negated, family, hypothetical or recommendations)
  function aneurysmsIn(x, sen) {
    const ments = (x.mentions || []).filter((m) => m.countable && m.span.start >= sen.start && m.span.end <= sen.end && !SKIP_STATUS.has(m.status));
    const lids = [...new Set(ments.map((m) => m.lesionId).filter(Boolean))];
    const locs = []; for (const m of ments) { if (m.lesionId) continue; const l = m.location; if (l && l.artery && !locs.some((z) => z.side === l.side && z.artery === l.artery && (z.segment || '') === (l.segment || ''))) locs.push(l); }
    const plural = ments.some((m) => m.plural || (m.location && (m.location.plural || m.location.side === 'bilateral')));
    const n = lids.length + locs.length;
    return { ments, lids, locs, n, several: n > 1 || plural || (ments.length > 0 && SEVERAL_WORD.test(sen.text)) };
  }
  // F8 IA-2: a hedge word just before a device word ("questionable clip artifact", "probable coil mass", "apparent coil mass").
  // Tested on the sentence with negations blanked, and not after no/not/without ("no apparent coil compaction").
  const HEDGE_DEV = /(?<!\b(?:no|not|without)\s+)\b(?:questionabl[ey]|probabl[ey]|apparent(?:ly)?|possibl[ey]|suspected|presumed|presumabl[ey]|likely|equivocal|indeterminate|(?:may|might|could)\s+(?:represent|be)|suggest(?:s|ive\s+of|ing)?)\s+(?:(?:a|an|the|some|small|residual|metallic|surgical|endovascular|aneurysm(?:al)?)\s+){0,2}(?:coil|clip|stent|flow[- ]?diver\w*|pipeline|device|embolization\s+material)\w*|\?\s*(?:coil|clip|stent|flow[- ]?diver\w*|pipeline|device)\w*/i;
  // The decision for one sentence, or null when it has no treatment words.
  function gateSentence(text, x, sen, mt, labelAt) {
    const st = sen.text; const A = aneurysmsIn(x, sen); const ments = A.ments;
    const re = new RegExp((ments.length ? TX_WORDS : TX_ALONE).source, 'gi'); const words = []; let m;
    const tOther = []; { const R = new RegExp(TREATED_OTHER.source, 'gi'); let q; while ((q = R.exec(st))) tOther.push(q.index); }
    while ((m = re.exec(st))) if (!tOther.includes(m.index)) words.push({ raw: m[0], at: m.index }); // F7-3: "treated conservatively"
    if (!words.length) return tOther.length ? { sentenceIdx: sen.idx, kind: 'not-treatment', rule: 'TX-OTHER-USE', why: '"treated" is about something else ("treated conservatively", "treated hypertension")', A, reasons: [] } : null; // F7-3: kept so the Phase 2 reader's "treated" word is dropped too
    if (!ments.length && OTHER_TARGET.test(st)) return null; // "coiled AVM feeder", "carotid stent": another target, no aneurysm named
    // recognised negations of the treatment words
    const negSpans = []; let notTreated = false;
    for (const R of [new RegExp(NOT_TREATED.source, 'gi'), new RegExp(NEG_TX.source, 'gi')]) { let q; while ((q = R.exec(st))) { negSpans.push({ start: q.index, end: q.index + q[0].length }); if (R.source === NOT_TREATED.source) notTreated = true; } }
    const inNeg = (w) => negSpans.some((z) => w.at >= z.start && w.at < z.end);
    const affirm = words.filter((w) => !inNeg(w));
    let rest = st; for (const z of negSpans) rest = rest.slice(0, z.start) + ' '.repeat(z.end - z.start) + rest.slice(z.end);
    const retreatNeg = new RegExp(RETREAT_NEG.source, 'i').test(st);
    rest = blank(blank(blank(rest, NEG_BENIGN), RETREAT_NEG), NEG_PLAN); const un = rest.match(NEG_ANY); // FA-6: negated need blanked
    const lead = affirm[0] || words[0];
    const d = TR.describe(st, lead.at, { section: sen.section, sectionLabel: labelAt(sen.start), modality: mt.modality || '', reportDate: mt.date || '' });
    if (retreatNeg) d.retreat = false; // RRA-04: "not retreated" is not retreatment
    if (d.retreat && IF_WORDS.test(st)) d.retreat = false; // F8 IA-5
    const span = { start: sen.start + lead.at, end: sen.start + lead.at + lead.raw.length };
    const G = { sentenceIdx: sen.idx, raw: lead.raw, span, tx: d, A, reasons: [], kind: '', rule: '' };
    if (ments.length && ments.every((q) => !q.location)) G.bare = true; // F8 IA-3: "the previously coiled aneurysm" (no location written)
    if (FAMILY.test(st) || (x.mentions || []).some((q) => q.status === 'family' && q.span.start >= sen.start && q.span.end <= sen.end)) { G.kind = 'family'; G.rule = 'TX-FAMILY'; G.why = 'about a family member, not this patient'; return G; }
    const planned = PLAN.test(blank(st, NEG_PLAN)) || HYPO.test(st); // FA-6: "retreatment not indicated" is not a plan
    if (!affirm.length && !un && !planned) { G.kind = notTreated ? 'stated-untreated' : 'negated'; G.rule = notTreated ? 'TX-NOT-TREATED' : 'TX-NEGATED'; G.why = notTreated ? 'the words say the aneurysm has not been treated' : 'the treatment words are negated ("no", "without")'; return G; }
    if (planned) G.reasons.push('planned, proposed or hypothetical treatment wording');
    if (un) G.reasons.push(`negation ("${un[0].trim()}") in the sentence with the treatment words`);
    else if (!affirm.length) G.reasons.push('the treatment words are negated');
    if (A.several) G.reasons.push('the sentence names more than one aneurysm');
    if (ments.length && OTHER_TARGET.test(st)) G.reasons.push(`treatment words near another target ("${st.match(OTHER_TARGET)[0]}")`);
    else if (OTHER_DISEASE.test(rest)) G.reasons.push(`treatment words near another disease ("${rest.match(OTHER_DISEASE)[0]}"); it may not be for the aneurysm`);
    else if (STENT_VESSEL.test(st)) G.reasons.push(`a stent in a vessel is named ("${st.match(STENT_VESSEL)[0]}"); it may not be for the aneurysm`);
    if (TIMING_UNCLEAR.test(st)) G.reasons.push('treatment is named ("prior to", "before", "pre-"), but whether it had happened by this exam is not clear');
    if (d.attempted) G.reasons.push('attempted, aborted, failed or not possible treatment');
    if (d.hedged) G.reasons.push('uncertain wording ("possible", "probably", "?") about the treatment');
    else if (HEDGE_DEV.test(rest)) G.reasons.push(`uncertain wording about the device ("${rest.match(HEDGE_DEV)[0]}")`);
    // FA-1: no words show the treatment already happened
    // F7-1: the sign must sit beside one of the affirmed treatment words (see clauseAround)
    const ctx = { section: sen.section, sectionLabel: labelAt(sen.start), modality: mt.modality || '', reportDate: mt.date || '' };
    const repY = +(String(mt.date || '').slice(0, 4)) || 0;
    const pastNear = affirm.some((w) => {
      // a past participle counts, unless it is future or wished for ("to be coiled", "will be clipped", "could be treated")
      if (PAST_WORD.test(w.raw) && !/\b(?:be|being|get|getting)\s+(?:\w+ly\s+)?$/i.test(st.slice(0, w.at))) return true;
      const W = clauseAround(st, w.at, w.raw.length); const dl = TR.describe(W.text, W.at, ctx);
      if (dl.when === 'earlier' || dl.when === 'this-exam') return true;
      if (DONE_NEAR.test(W.text)) return true;
      // a bare or bracketed year beside the treatment words ("coil embolization (2016)", "coil embolization 2016")
      const ys = (W.text.match(/\b(?:19|20)\d{2}\b/g) || []).map(Number); return ys.length > 0 && (!repY || ys.every((y) => y <= repY));
    });
    const yr = (st.match(/\b(?:19|20)\d{2}\b/g) || []).map(Number); const repYr = +(String(mt.date || '').slice(0, 4)) || 0;
    if (repYr && yr.some((y) => y > repYr)) G.reasons.push('a year after this exam is written with the treatment words');
    else if (!planned && affirm.length && !pastNear) G.reasons.push('the words do not show that the treatment already happened (no "status post", "previously", past-tense verb or date)');
    if (!G.reasons.length) { G.kind = 'treated'; G.rule = ments.length ? 'TX-WORDS' : 'TX-WORDS-ALONE'; G.why = ''; return G; }
    const past = pastNear; // F7-1: a plan with a history word elsewhere is still a plan
    G.kind = planned && !un && !d.attempted && !past ? 'planned' : 'maybe';
    G.rule = G.kind === 'planned' ? 'TX-REVIEW-PLANNED' : 'TX-REVIEW';
    G.why = (G.kind === 'planned' ? 'not a clear treatment statement (no treatment counted): ' : 'not a clear treatment statement: ') + G.reasons.join('; ');
    return G;
  }
  function readReport(text, x, meta) {
    const out = []; out.gates = new Map(); if (!x || !x.sentences) return out; const mt = meta || {};
    const secs = x.sections || [];
    const labelAt = (pos) => { let lab = ''; for (const h of secs) if (h.headStart <= pos && pos < (h.end == null ? Infinity : h.end)) lab = h.label || ''; return lab; };
    for (const sen of x.sentences) {
      if (sen.section === 'recommendation') continue;
      const G = gateSentence(text, x, sen, mt, labelAt); if (!G) continue;
      out.gates.set(sen.idx, G); if (G.kind === 'not-treatment') continue;
      const rec = { kind: G.kind, lesionId: null, location: null, rule: G.rule, raw: G.raw, span: G.span, sentenceIdx: sen.idx, why: G.why, tx: G.tx };
      if (G.kind === 'maybe' || G.kind === 'planned') rec.review = G.why;
      const A = G.A;
      // one record for each aneurysm the sentence names (a clear sentence names one or none)
      const targets = A.lids.map((lid) => ({ lesionId: lid })).concat(A.locs.map((l) => ({ location: l })));
      if (targets.length > 1) for (const t of targets) out.push(Object.assign({}, rec, t, { several: true }));
      else if (targets.length === 1) out.push(Object.assign({}, rec, targets[0], A.several ? { several: true } : {}));
      else out.push(Object.assign({}, rec, A.several ? { several: true } : {}));
    }
    return out;
  }

  // Assign every treatment record of a patient to an aneurysm (track) or to none. `opts.events`: [{ eventId, date ('YYYY-MM-DD'
  // or ''), obs (an observation id) or location, source }] already restricted to this patient.
  function patient(M, extractionById, reportsById, events, reviews) {
    const trackOf = new Map(); for (const T of M.tracks) for (const o of T.obs) trackOf.set(o.obsId, T);
    const obsById = new Map(M.observations.map((o) => [o.obsId, o]));
    const ev = []; // { trackId|null, date, reportId, kind, source, rule, raw, why, obsId }
    const notes = [];
    const fitTrack = (loc) => { const fits = M.tracks.filter((T) => { const v = MT.compareLoc(loc, T.location).verdict; return v === 'match' || v === 'partial'; }); return fits.length === 1 ? fits[0] : null; };
    for (const e of M.exams) {
      const r = reportsById.get(e.reportId); const x = extractionById.get(e.reportId); if (!r || !x) continue;
      const recs = readReport(r.text || '', x, { modality: e.modality, date: e.date });
      // F8 IA-3: with more than one aneurysm followed, a sentence whose aneurysm words carry no location ("the previously
      // coiled aneurysm") does not say which aneurysm it is. The Phase 2 reader may tie it to the aneurysm named nearby;
      // that tie is not trusted for treatment: the sentence goes to review for every aneurysm of the patient.
      if (M.tracks.length > 1 && recs.gates) {
        const BARE_WHY = 'not a clear treatment statement: the sentence does not say which aneurysm (no location is written), and this patient has more than one aneurysm';
        for (const G of recs.gates.values()) {
          if (!G.bare || G.kind !== 'treated') continue;
          G.kind = 'maybe'; G.rule = 'TX-REVIEW'; G.why = BARE_WHY; G.reasons = (G.reasons || []).concat(['no location written; more than one aneurysm followed']);
          for (const q of recs) if (q.sentenceIdx === G.sentenceIdx && q.kind === 'treated') Object.assign(q, { kind: 'maybe', rule: 'TX-REVIEW', why: BARE_WHY, review: BARE_WHY, lesionId: null, location: null, bare: true });
        }
      }
      // lesion-level wording kept by the Phase 2 reader ("coiled", "residual filling") is treatment too
      // Review rule: these words count only where the sentence that holds them passes the same clear-sentence check
      // (gates from readReport); a sentence that goes to review sends them to review too, and a note sentence drops them.
      for (const o of M.observations.filter((q) => q.reportId === e.reportId)) {
        const own = (x.mentions || []).filter((m) => m.lesionId === o.lesionId);
        const senOf = (idx) => x.sentences.find((z) => z.idx === idx);
        if (o.status === 'post-treatment') {
          const sids = [...new Set(own.filter((m) => m.status === 'post-treatment').map((m) => m.sentenceIdx))];
          const rv = sids.map((i) => { const G = recs.gates && recs.gates.get(i); if (G && G.kind === 'maybe') return G.why; const sn = senOf(i); return sn && aneurysmsIn(x, sn).several ? 'post-treatment wording in a sentence that names more than one aneurysm' : ''; }).filter(Boolean);
          if (sids.length && rv.length === sids.length) recs.push({ kind: 'maybe', lesionId: o.lesionId, rule: 'TX-REVIEW', raw: 'post-treatment wording', why: 'not a clear treatment statement: ' + rv[0].replace(/^not a clear treatment statement: /, ''), review: rv[0], sentenceIdx: sids[0] });
          else recs.push({ kind: 'treated', lesionId: o.lesionId, rule: 'TX-LESION-POSTTX', raw: 'post-treatment wording', why: 'residual, recurrent or post-treatment wording about this aneurysm', sentenceIdx: o.sentenceIdx });
        } else if (o.treatedWords.length) {
          const sids = [...new Set(own.filter((m) => m.treatedWord).map((m) => m.sentenceIdx))];
          const Gs = sids.map((i) => recs.gates && recs.gates.get(i)).filter(Boolean);
          if (Gs.some((G) => G.kind === 'treated') || (!Gs.length && !sids.some((i) => { const sn = senOf(i); return sn && aneurysmsIn(x, sn).several; }))) recs.push({ kind: 'treated', lesionId: o.lesionId, rule: 'TX-LESION-WORD', raw: o.treatedWords.join(', '), why: 'the aneurysm is described as ' + o.treatedWords.join(', '), sentenceIdx: o.sentenceIdx });
          else if (Gs.some((G) => G.kind === 'maybe') || !Gs.length) { const G = Gs.find((z) => z.kind === 'maybe'); const why = G ? G.why : 'not a clear treatment statement: the sentence names more than one aneurysm'; recs.push({ kind: 'maybe', lesionId: o.lesionId, rule: 'TX-REVIEW', raw: o.treatedWords.join(', '), why, review: why, sentenceIdx: G ? G.sentenceIdx : o.sentenceIdx, span: G ? G.span : null }); }
          // otherwise the sentence is a note (not treated, planned, family): the word is not treatment
        }
      }
      for (const q of recs) {
        if (q.kind === 'planned' || q.kind === 'stated-untreated' || q.kind === 'negated' || q.kind === 'family') {
          let nT = null; if (q.lesionId) { const oid = `${e.reportId}:${q.lesionId}`; nT = obsById.get(oid) ? trackOf.get(oid) : null; } else if (q.location) nT = fitTrack(q.location);
          notes.push(Object.assign({ reportId: e.reportId, date: e.date, kind: q.kind, rule: q.rule, raw: q.raw, why: q.why, sentenceIdx: q.sentenceIdx, span: q.span || null, trackId: nT ? nT.trackId : null }, q.review ? { review: q.review } : {})); continue;
        }
        let T = null, obsId = null, how = '';
        if (q.lesionId) { obsId = `${e.reportId}:${q.lesionId}`; const o = obsById.get(obsId); T = o ? trackOf.get(obsId) : null; how = 'the aneurysm named in the same clause'; }
        else if (q.location) {
          T = fitTrack(q.location); how = T ? 'its location fits one aneurysm of this patient' : '';
          // treatment of a named aneurysm that is clearly none of this patient's followed aneurysms (another artery, or
          // another segment) is kept as a note and holds back no exam. A side-only difference may be a side error, so it is
          // still "may concern" (ALA3-06).
          if (!T && M.tracks.length && M.tracks.every((Tk) => { const c = MT.compareLoc(q.location, Tk.location); return c.verdict === 'different' && !(Tk.location && q.location.artery === Tk.location.artery && c.rule === 'MT-SIDE-DIFF'); })) {
            notes.push({ reportId: e.reportId, date: e.date, kind: 'other-aneurysm', rule: 'TX-OTHER-ANEURYSM', raw: q.raw, why: 'treatment of an aneurysm at another site, not one followed here', sentenceIdx: q.sentenceIdx, location: q.location });
            continue;
          }
          if (!T) q.why = q.why || 'the location named fits no single aneurysm of this patient';
        }
        else if (!q.several) q.why = q.why || 'no aneurysm is named with the treatment words';
        const d = q.tx || null;
        const txf = d ? { type: d.type, typeLabel: d.typeLabel, group: d.group, types: d.types, when: d.when, whenRule: d.whenRule, whenWhy: d.whenWhy, retreat: d.retreat, staged: d.staged, hedged: d.hedged, attempted: d.attempted, written: d.written }
          : { type: '', typeLabel: '', group: '', types: [], when: 'not-stated', whenRule: '', whenWhy: '', retreat: false, staged: false, hedged: false, attempted: false, written: null };
        const base = { trackId: T ? T.trackId : null, obsId, reportId: e.reportId, kind: q.kind, rule: q.rule, raw: q.raw, why: q.why || how, sentenceIdx: q.sentenceIdx, span: q.span || null, examDate: e.date, modality: e.modality };
        ev.push(Object.assign({}, base, txf, { date: e.date, source: 'report words' }, q.kind === 'maybe' && q.review ? { reviewWhy: q.review } : {}));
        if (q.kind !== 'treated' || !d) continue;
        // the report is the procedure itself: a treatment dated on this exam's date
        if (d.when === 'this-exam') ev.push(Object.assign({}, base, txf, { date: e.date, source: 'procedure report', rule: 'TX-PROC-REPORT', why: d.whenWhy }));
        // a full date written beside earlier-treatment wording: a dated treatment, kept for review
        else if (d.written && d.written.state === 'stated' && d.written.date < e.date) ev.push(Object.assign({}, base, txf, { date: d.written.date, source: 'date written in a report', rule: 'TX-WRITTEN-DATE', why: `the report writes the treatment date ("${d.written.raw}")`, review: 'a treatment date read from report words, not from a procedure record: check it' }));
        else if (d.written && d.written.state === 'stated' && d.written.date > e.date) notes.push({ reportId: e.reportId, date: e.date, kind: 'later-date', rule: 'TX-WRITTEN-LATER', raw: q.raw, why: `a written date ("${d.written.raw}") later than the exam: not counted as treatment`, sentenceIdx: q.sentenceIdx, trackId: base.trackId });
        else if (d.written && d.written.state === 'approximate') ev[ev.length - 1].approxDate = d.written;
      }
    }
    for (const E of events || []) {
      let T = null;
      if (E.obs && trackOf.has(E.obs)) T = trackOf.get(E.obs);
      else if (E.location) T = fitTrack(normLoc(E.location));
      const C = E.procedure && TR ? TR.classify(E.procedure) : null;
      const typ = E.type ? { type: E.type, typeLabel: E.typeLabel || (TR.TYPES[E.type] || {}).label || E.type, group: E.group || (TR.TYPES[E.type] || {}).group || '', types: E.types || [E.type] } : C ? { type: C.type, typeLabel: C.label, group: C.group, types: C.types } : { type: '', typeLabel: '', group: '', types: [] };
      ev.push(Object.assign({ trackId: T ? T.trackId : null, obsId: E.obs || null, date: E.date || '', reportId: '', kind: 'treated', source: E.source || 'treatment event', rule: E.date ? 'TX-EVENT-DATED' : 'TX-EVENT-UNDATED', raw: E.eventId || '', why: T ? '' : 'the event names no single aneurysm of this patient', eventId: E.eventId || '', procedure: E.procedure || '', where: E.where || '', retreat: !!E.retreat, staged: !!E.staged, when: 'event' }, typ));
    }
    // usable phase reviews (initials required, D9)
    const phaseReview = new Map(); const ignored = [];
    for (const R of reviews || []) {
      if (!R || R.kind !== 'phase') continue;
      if (!R.reviewer || !String(R.reviewer).trim()) { ignored.push({ review: R, reason: 'no reviewer initials' }); continue; }
      if (!['pre', 'post', 'treatment', 'uncertain'].includes(R.phase) || !R.obs) { ignored.push({ review: R, reason: 'phase review needs obs and phase pre, post, treatment or uncertain' }); continue; }
      phaseReview.set(R.obs, R);
    }
    const anyAttributedIn = (reportId) => ev.some((q) => q.reportId === reportId && q.trackId && q.kind === 'treated');
    for (const T of M.tracks) {
      const mine = ev.filter((q) => q.trackId === T.trackId);
      const dated = mine.filter((q) => q.kind === 'treated' && q.source !== 'report words' && q.date).map((q) => q.date).sort();
      const undated = mine.filter((q) => q.kind === 'treated' && q.source !== 'report words' && !q.date);
      const words = mine.filter((q) => q.kind === 'treated' && q.source === 'report words').map((q) => q.date).sort();
      // treatment wording that may be about this aneurysm: its own "maybe" wording, wording on an observation that may be
      // this aneurysm (uncertain match), and wording tied to no aneurysm (unless that report ties treatment to an aneurysm)
      const maybe = mine.filter((q) => q.kind === 'maybe').map((q) => ({ date: q.date, why: q.why, reportId: q.reportId }));
      for (const q of ev) {
        if (q.trackId === T.trackId || q.kind === 'planned') continue;
        if (q.trackId && T.laterMaybe.includes(q.trackId)) maybe.push({ date: q.date, why: 'treatment words about a description that may be this aneurysm (uncertain match)', reportId: q.reportId });
        else if (q.trackId && T.possibleSameAs.includes(q.trackId)) maybe.push({ date: q.date, why: 'treatment words about an aneurysm that may be this one (uncertain match)', reportId: q.reportId });
        else if (!q.trackId && q.date && !(q.reportId && anyAttributedIn(q.reportId))) maybe.push({ date: q.date, why: 'treatment words not tied to one aneurysm: ' + q.why, reportId: q.reportId });
        else if (!q.trackId && !q.date) maybe.push({ date: '', why: 'a treatment record with no date that names no single aneurysm', reportId: '' });
      }
      const B = { kind: 'none', date: '', firstWordsDate: words[0] || '', knownDates: dated, undatedEvents: undated.length, evidence: mine, maybe, why: '' };
      if (dated.length) {
        B.kind = 'known'; B.date = dated[0]; B.why = `first known treatment date ${dated[0]}`;
        if (words.length && words[0] < dated[0]) { B.kind = 'unknown'; B.date = ''; B.wordsBound = words[0]; B.why = `report words on ${words[0]} show treatment before the first known treatment date (${dated[0]}), so the first treatment date is not known`; }
        else if (undated.length) { B.kind = 'unknown'; B.date = ''; B.wordsBound = words[0] || dated[0]; B.why = 'a treatment record for this aneurysm has no date, so the first treatment may be earlier than the dated one'; }
      } else if (words.length) { B.kind = 'unknown'; B.wordsBound = words[0]; B.why = `treatment first shown by report words on ${words[0]}; the treatment date is not known`; }
      else if (undated.length) { B.kind = 'unknown'; B.wordsBound = ''; B.why = 'a treatment record for this aneurysm has no date'; }
      // Phase 4: reasons to review this aneurysm's treatment
      B.review = [];
      for (const q of mine) if (q.review) B.review.push(`${q.review} (${q.date}, from the report of ${q.examDate})`);
      for (const q of mine.filter((z) => z.approxDate)) B.review.push(`a report of ${q.date} writes an approximate treatment time ("${q.approxDate.raw}": ${q.approxDate.why}); it is not used as the date`);
      // review rule: every sentence sent to review is listed with its words, for this aneurysm and, when it names no single
      // aneurysm, for every aneurysm of the patient
      const quote = (q) => (q.span && reportsById.get(q.reportId) ? `"${(reportsById.get(q.reportId).text || '').slice(q.span.start, q.span.end)}"` : `"${q.raw}"`);
      B.reviewItems = [];
      const addItem = (q, why) => { const line = `${q.date}: ${why} (words ${quote(q)})`; if (!B.review.includes(line)) { B.review.push(line); B.reviewItems.push({ date: q.date, reportId: q.reportId, rule: q.rule, why, span: q.span || null, raw: q.raw }); } };
      for (const q of mine.filter((z) => z.kind === 'maybe')) addItem(q, q.why);
      for (const q of ev.filter((z) => !z.trackId && z.kind === 'maybe' && z.reportId)) addItem(q, 'treatment words not tied to one aneurysm: ' + q.why);
      for (const n of notes.filter((z) => z.review && (z.trackId === T.trackId || !z.trackId))) addItem(n, n.trackId ? n.review : 'treatment words not tied to one aneurysm: ' + n.review);
      // RRA-03: clear treatment words that name no aneurysm ("Status post coiling.", "Clip artifact from a prior craniotomy.")
      // are not counted as treatment for any aneurysm. They are listed with their words for every aneurysm of the patient,
      // also when they are in the last report. Not listed when the same report ties treatment words to an aneurysm
      // ("Coiled left PCOM aneurysm. Coil mass artifact.").
      for (const q of ev.filter((z) => !z.trackId && z.kind === 'treated' && z.source === 'report words' && z.reportId && !anyAttributedIn(z.reportId))) addItem(q, 'not a clear treatment statement: the treatment words name no aneurysm, so they are not tied to one');
      B.procedureReports = [...new Set(mine.filter((q) => q.source === 'procedure report').map((q) => q.reportId))];
      T.boundary = B;
      T.treatment = B.kind === 'none' ? 'none found in these reports' : B.kind === 'known' ? 'treated (date known)' : 'treated (date not known)';
      T.treatmentSummary = TR.summarize(mine, B);
      // Phase 4: the first report that shows treatment says it was earlier ("status post", "prior", coil mass seen)
      const earlierOn = (d) => mine.some((q) => q.kind === 'treated' && q.source === 'report words' && q.date === d && q.when === 'earlier');
      B.earlierOnBound = !!(B.wordsBound && earlierOn(B.wordsBound));
      for (const x of T.treatmentSummary.disagreements) B.review.push(x);
      for (const o of T.obs) {
        let ph = 'pre', why = 'no treatment of this aneurysm found up to this exam';
        const ownWords = mine.some((q) => q.kind === 'treated' && q.obsId === o.obsId);
        if (B.procedureReports.includes(o.reportId)) { ph = 'treatment'; why = 'this report is the treatment procedure for this aneurysm'; }
        else if (B.kind === 'known') {
          if (o.date < B.date) { ph = 'pre'; why = `before the treatment date (${B.date})`; }
          else if (o.date === B.date) { ph = 'uncertain'; why = `same day as the treatment (${B.date}); order on that day is not known`; }
          else { ph = 'post'; why = `after the treatment date (${B.date})`; }
        } else if (B.kind === 'unknown') {
          const c = B.wordsBound;
          if (!c) { ph = 'uncertain'; why = B.why; }
          else if (o.date > c || ownWords) { ph = 'post'; why = ownWords ? 'this report describes the aneurysm as treated' : `after the first report that shows treatment (${c})`; }
          else if (o.date === c && earlierOn(c)) { ph = 'post'; why = `the report of ${c} says the treatment was before this exam ("status post", "prior", device seen)`; }
          else if (o.date === c) { ph = 'uncertain'; why = `same day as the first report that shows treatment (${c}); order not known`; }
          else { ph = 'uncertain'; why = `before the first report that shows treatment (${c}), but the treatment date is not known, so this exam could be before or after it`; }
        }
        if (ph === 'pre') {
          const m = maybe.filter((q) => !q.date || q.date <= o.date)[0];
          if (m) { ph = 'uncertain'; why = m.date ? `from ${m.date}: ${m.why}` : m.why; }
        }
        o.phaseMachine = ph; o.phaseWhy = why; o.phase = ph; o.phaseReviewer = '';
        const R = phaseReview.get(o.obsId); if (R) { o.phase = R.phase; o.phaseReviewer = R.reviewer; o.phaseReviewReason = R.reason || ''; }
      }
    }
    return { events: ev, notes, ignoredReviews: ignored };
  }

  // Phase of an exam date for one aneurysm when the exam has no description of it (Phase 4: post-treatment words with no
  // aneurysm named). Same rules as above, without the exam's own words.
  function phaseAt(T, date, reportId) {
    const B = T.boundary; if (!B) return { phase: 'uncertain', why: 'treatment not read' };
    if (reportId && (B.procedureReports || []).includes(reportId)) return { phase: 'treatment', why: 'this report is the treatment procedure for this aneurysm' };
    if (B.kind === 'known') return date < B.date ? { phase: 'pre', why: `before the treatment date (${B.date})` } : date === B.date ? { phase: 'uncertain', why: `same day as the treatment (${B.date})` } : { phase: 'post', why: `after the treatment date (${B.date})` };
    if (B.kind === 'unknown') {
      const c = B.wordsBound; if (!c) return { phase: 'uncertain', why: B.why };
      if (date === c && B.earlierOnBound) return { phase: 'post', why: `the report of ${c} says the treatment was before this exam` };
      return date > c ? { phase: 'post', why: `after the first report that shows treatment (${c})` } : { phase: 'uncertain', why: date === c ? `same day as the first report that shows treatment (${c})` : `before the first report that shows treatment (${c}); treatment date not known` };
    }
    return { phase: 'pre', why: 'no treatment of this aneurysm found' };
  }

  const api = { VERSION, readReport, gateSentence, aneurysmsIn, patient, phaseAt, normLoc, TX_WORDS, TX_ALONE, PLAN, NOT_TREATED, TIMING_UNCLEAR, NEG_TX, FAMILY };
  ALA.timeline = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
