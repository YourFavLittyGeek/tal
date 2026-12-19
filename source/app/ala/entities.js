/* ALA entities: aneurysm mentions in one report, their location, context, and which mentions describe the same
   aneurysm inside that report ("lesions"). Phase 2. Matching aneurysms ACROSS reports is Phase 3 and is not done here.
   Infundibulum and junctional dilatation are recorded and flagged but never counted as aneurysms.
   A mention with no location keeps "location not stated"; it is joined to a lesion only when the report describes
   exactly one located aneurysm, and the reason is recorded. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const TX = ALA.text || (isNode ? require('./text.js') : null);
  const AN = ALA.anatomy || (isNode ? require('./anatomy.js') : null);
  const CX = ALA.context || (isNode ? require('./context.js') : null);
  const VERSION = 'entities-1.5.1'; // 1.5.1: fixes audit FA-7 (count lists)

  // Head words. Rule ID EN-<id>. `countable` false: recorded and flagged, never counted as an aneurysm.
  const HEADS = [
    ['PSEUDO', 'pseudoaneurysm', true, /\bpseudo-?aneurysms?\b/gi],
    ['INFUND', 'infundibulum', false, /\binfundibul(?:um|a|ar\s+(?:dilat(?:at)?ion|origin|widening|enlargement))\b|\binfundibulum\b/gi],
    ['JUNCT', 'junctional dilatation', false, /\bjunctional\s+dilat(?:at)?ions?\b/gi],
    ['ANEU', 'aneurysm', true, /\b(?:micro-?)?aneurysms?\b|\baneurysmal\s+(?:dilat(?:at)?ion|outpouching|sac|formation|change)s?\b/gi],
    ['OUTP', 'outpouching', true, /\bout-?pouchings?\b/gi],
    ['BLISTER', 'blister aneurysm', true, /\bblister(?:-type)?\s+(?:lesion|aneurysm)s?\b/gi],
    ['FUSI', 'fusiform dilatation', true, /\bfusiform\s+(?:dilat(?:at)?ion|enlargement|ectasia)s?\b/gi],
  ];
  const HEAD_ANY = new RegExp(HEADS.map((h) => '(?:' + h[3].source + ')').join('|'), 'gi'); // any aneurysm word (ALA4F-04)
  const MORPH = [['saccular', /\bsaccular\b/i], ['fusiform', /\bfusiform\b/i], ['dissecting', /\bdissect(?:ing|ion)\b/i], ['blister', /\bblister\b/i], ['mycotic', /\bmycotic|infectious\b/i], ['bilobed', /\bbi-?lobed\b/i], ['multilobed', /\bmulti-?lob(?:ed|ulated)\b/i], ['daughter sac or bleb', /\bdaughter\s+sac|\bblebs?\b/i], ['wide neck', /\bwide-?neck(?:ed)?\b|\bbroad-?based\b/i], ['partially thrombosed', /\b(?:partially\s+)?thrombosed\b/i], ['giant', /\bgiant\b/i]];
  const SIZE_WORD = /\b(tiny|small|very\s+small|punctate|minute|subcentimeter|sub-centimeter|large|giant|moderate(?:-sized)?|medium(?:-sized)?)\b/i;
  const TREATED = /\b(clipped|coiled|embolized|embolised|treated|repaired|stented|wrapped|trapped|post-?(?:clipping|coiling))\b/i;
  // words right before a treated word that make it not treatment: hypothetical, not yet, never (ALA4-04)
  const TREATED_NOT = /\b(?:if|unless|whether|not(?:\s+yet)?|never|yet\s+to\s+be|to\s+be|be(?:ing)?|should|would|could|can|may|might|once|until|before\s+being)\s+(?:(?:been|be|it|this|they|the\s+aneurysm)\s+){0,2}$|\b(?:not|never)\s+(?:(?:been|yet|ever|previously|already|prior|formally|surgically|endovascularly)\s+){1,2}$/i; // second part: "not previously coiled", "never previously treated" (ALA4F-03)
  // Wording about a treated aneurysm (residual filling, recurrence, recanalization, neck remnant). Read in Phase 4;
  // in Phase 2 such a mention is marked "post-treatment wording" and is never read as "aneurysm absent" or "aneurysm present".
  const POST_TX_BEFORE = /\b(?:residual|recurrent|recurrence\s+of\s+(?:the\s+)?|recanali[sz]ed|regrowth\s+of\s+(?:the\s+)?|remnant)\s*(?:\w+\s+){0,1}$/i;
  const POST_TX_AFTER = /^\s*(?:,\s*)?(?:(?:with|showing|demonstrating)\s+)?(?:an?\s+)?(?:(?:small|tiny|minimal|minor|[\d.]+\s*(?:mm|cm))\s+)?(?:neck\s+|dome\s+|sac\s+)?(?:filling|opacification|remnant|recurrence|recanali[sz]ation|regrowth|coil\s+compaction|(?:residual|recurrent)\s+(?:neck|dome|sac|filling|component|portion|aneurysm))\b|^\s*(?:,\s*)?(?:(?:is|was|now)\s+)?(?:status\s+post|s\/p|post|after|following)\s+(?:surgical\s+|endovascular\s+|prior\s+)?(?:clipping|coiling|coil\s+embolization|embolization|treatment|stenting|stent-assisted\s+coiling|flow\s+diversion|pipeline\s+embolization)\b/i;
  // An aneurysm of a vessel outside the head (aorta, heart, abdomen, limbs). Recorded with flag non_cerebral and never
  // counted, grouped or given a size (ALA2-10). Rule EN-NONCEREBRAL.
  const NON_CEREBRAL_BEFORE = /\b(?:aort(?:a|ic)|abdominal|thoracic|thoracoabdominal|ventricular|cardiac|coronary|popliteal|splenic|renal|iliac|femoral|mesenteric|hepatic|subclavian|septal|atrial\s+septal)\s+(?:\w+\s+){0,1}$/i;
  const NON_CEREBRAL_AFTER = /^\s*(?:of|in|involving|at)\s+(?:the\s+)?(?:(?:abdominal|thoracic|ascending|descending|infrarenal)\s+)?(?:aorta|aortic|heart|left\s+ventricle|ventricle|coronary|popliteal|splenic|renal|iliac|femoral|mesenteric|hepatic|subclavian)\b/i;
  const NUMBER_WORD = { two: 2, three: 3, four: 4, five: 5, multiple: null, several: null, '2': 2, '3': 3, '4': 4 };

  let seq = 0;
  // Finds mentions in all sentences of one report. Returns { mentions, lesions, flags }.
  function find(text, split, reportId) {
    const mentions = []; seq = 0;
    for (const sen of split.sentences) {
      const sclauses = TX.clauses(sen);
      for (const [ci, cl] of sclauses.entries()) {
        const locs = AN.locate(text, cl.start, cl.end);
        const heads = [];
        for (const [id, kind, countable, re] of HEADS) {
          re.lastIndex = 0; const seg = text.slice(cl.start, cl.end); let m;
          while ((m = re.exec(seg))) { const s = cl.start + m.index, e = s + m[0].length; if (heads.some((h) => s < h.end && e > h.start)) continue; heads.push({ id, kind, countable, start: s, end: e, raw: m[0], plural: /s$/i.test(m[0]) && !/sac$|ss$/i.test(m[0]) }); }
        }
        heads.sort((a, b) => a.start - b.start);
        // "infundibulum versus small aneurysm at the left PCOM": two readings of one finding share its location
        const alt = new Map();
        for (let i = 0; i + 1 < heads.length; i++) { const g = text.slice(heads[i].end, heads[i + 1].start); if (/^\s*(?:versus|vs\.?|or)\s+(?:an?\s+)?(?:\w+\s+){0,2}$/i.test(g)) { alt.set(i, i + 1); alt.set(i + 1, i); } }
        heads.forEach((h, hi) => {
          // "the coiled aneurysm" in a clause that also says "aneurysm" twice: each head is its own mention.
          const prevHeadEnd = hi ? heads[hi - 1].end : cl.start; const nextHeadStart = heads[hi + 1] ? heads[hi + 1].start : cl.end;
          let linked = linkLocations(text, h, locs, prevHeadEnd, nextHeadStart);
          if (!linked.length && alt.has(hi)) { const o = heads[alt.get(hi)]; const ol = linkLocations(text, o, locs, alt.get(hi) ? heads[alt.get(hi) - 1].end : cl.start, heads[alt.get(hi) + 1] ? heads[alt.get(hi) + 1].start : cl.end); linked = ol.map((x) => ({ loc: x.loc, rule: 'EN-LOC-ALTERNATIVE' })); }
          const ctx = CX.assess(text, cl, h.start, h.end, { section: sen.section, sentenceStart: sen.start, sentenceText: sen.text });
          const near = text.slice(Math.max(prevHeadEnd, h.start - 60), Math.min(nextHeadStart, h.end + 30));
          const morph = MORPH.filter(([, re]) => re.test(near)).map(([n]) => n);
          const sizeWord = (text.slice(Math.max(prevHeadEnd, h.start - 40), h.start).match(SIZE_WORD) || [])[1] || '';
          // ALA4-03: the window stops at the next aneurysm word or the end of the clause, never in the next sentence.
          // ALA4-04: a treated word after "if", "not yet", "never", "to be", "should ... be" is not treatment.
          // ALA4F-04: for the last aneurysm word of a clause, the window also reaches into a following ", which ..." clause
          // ("aneurysm, which was previously clipped"), up to 60 characters, and never past another aneurysm word. If that
          // clause names another aneurysm, the window stops at the last comma before it, or does not reach in at all.
          let twEnd = Math.min(h.end + 25, nextHeadStart);
          const ncl = sclauses[ci + 1];
          if (!heads[hi + 1] && ncl && /^\s*,?\s*(?:which|that)\b/i.test(text.slice(ncl.start, ncl.end))) {
            // ALA4F2-11: with no other aneurysm word in the ", which" part, the window reaches to its end; the 60-character limit
            // stays only when another aneurysm word follows
            let lim = ncl.end; const nseg = text.slice(ncl.start, ncl.end); // look for another aneurysm word in the whole clause
            HEAD_ANY.lastIndex = 0; const nh = HEAD_ANY.exec(nseg);
            if (nh) { const cut = nseg.lastIndexOf(',', nh.index); lim = cut > 0 ? Math.min(ncl.end, h.end + 60, ncl.start + cut) : -1; }
            if (lim > twEnd) twEnd = lim;
          }
          const twFrom = Math.max(prevHeadEnd, h.start - 40); const twSeg = text.slice(twFrom, twEnd);
          let treated = ''; { const re = new RegExp(TREATED.source, 'gi'); let tm; while ((tm = re.exec(twSeg))) { const tAt = twFrom + tm.index; if (tAt < h.start && /,\s*(?:and|but|while|whereas)\b|\band\s+(?:the|an?)\b/i.test(text.slice(tAt + tm[0].length, h.start))) continue; if (!TREATED_NOT.test(text.slice(Math.max(twFrom + tm.index >= cl.end ? sclauses[ci + 1].start : cl.start, twFrom + tm.index - 40), twFrom + tm.index))) { treated = tm[1]; break; } } }
          const numM = text.slice(Math.max(prevHeadEnd, h.start - 40), h.start).match(/\b(two|three|four|five|multiple|several|[2-4])\s+(?:\w+\s+){0,4}$/i);
          const base = { reportId, sentenceIdx: sen.idx, section: sen.section, span: { start: h.start, end: h.end }, raw: h.raw, kind: h.kind, countable: h.countable, headRule: 'EN-' + h.id,
            status: ctx.status, certainty: ctx.certainty, contextRule: ctx.rule, cues: ctx.cues, morphology: morph, sizeWord: sizeWord.toLowerCase(), treatedWord: treated.toLowerCase(), plural: h.plural, anotherWord: /\b(?:second|another|additional|separate|third|other)\s+(?:\w+\s+){0,2}$/i.test(text.slice(Math.max(prevHeadEnd, h.start - 40), h.start)), refersToAll: h.plural && /\b(?:both|all|these|the\s+two|the\s+three|each\s+of\s+the)\s+(?:\w+\s+){0,1}$/i.test(text.slice(Math.max(prevHeadEnd, h.start - 30), h.start)), countStated: numM ? NUMBER_WORD[numM[1].toLowerCase()] : null, countWord: numM ? numM[1].toLowerCase() : '', flags: [] };
          if (h.countable && (NON_CEREBRAL_BEFORE.test(text.slice(Math.max(prevHeadEnd, h.start - 40), h.start)) || NON_CEREBRAL_AFTER.test(text.slice(h.end, Math.min(nextHeadStart, h.end + 50))))) { base.countable = false; base.nonCerebral = true; base.kind = 'non-cerebral aneurysm'; base.headRule = 'EN-NONCEREBRAL'; base.flags.push('non_cerebral'); linked = []; }
          if (h.countable && (POST_TX_BEFORE.test(text.slice(Math.max(prevHeadEnd, h.start - 30), h.start)) || POST_TX_AFTER.test(text.slice(h.end, Math.min(nextHeadStart, h.end + 40))))) { base.flags.push('post_treatment_wording'); base.statusAsWritten = base.status; base.status = 'post-treatment'; base.contextRule = 'EN-POSTTX'; }
          if (h.kind === 'infundibulum' || h.kind === 'junctional dilatation') base.flags.push('not_counted_' + (h.kind === 'infundibulum' ? 'infundibulum' : 'junctional'));
          if (treated) base.flags.push('treated_words');
          if (alt.has(hi)) base.flags.push('alternative_reading');
          // one mention per location; "bilateral" splits into right and left
          const out = [];
          if (!linked.length) out.push(Object.assign({}, base, { location: null, linkRule: 'EN-LOC-NONE' }));
          for (const L of linked) {
            if (L.loc.side === 'bilateral' && (h.plural || linked.length === 1)) {
              for (const sd of ['R', 'L']) out.push(Object.assign({}, base, { location: Object.assign({}, L.loc, { side: sd, sideRule: 'AN-SIDE-SPLIT', flags: L.loc.flags.concat('split_from_bilateral') }), linkRule: L.rule, splitFromBilateral: true }));
            } else out.push(Object.assign({}, base, { location: L.loc, linkRule: L.rule }));
          }
          if (out.length === 1 && h.plural && base.countStated && base.countStated > 1) {
            // "two left MCA aneurysms": one mention per stated aneurysm, same location; flagged because they cannot be told apart
            const one = out[0]; out.length = 0;
            for (let k = 0; k < base.countStated; k++) out.push(Object.assign({}, one, { flags: one.flags.concat('same_location_count'), copyOf: k ? 'stated count' : null }));
          } else if (out.length === 1 && h.plural && base.countStated == null && !base.refersToAll && !(out[0].location && out[0].location.plural) && h.kind !== 'infundibulum' && base.countable && GROUPED.has(base.status)) out[0].flags.push('plural_count_unclear'); // a family history of "aneurysms" says nothing about this exam's count (ALA2-23)
          for (const x of out) { seq++; x.mentionId = `${reportId}-M${seq}`; x.flags = x.flags.slice(); if (!x.location && x.countable) x.flags.push('location_unknown'); else if (x.location && x.location.side === 'unknown' && x.location.artery) x.flags.push('side_unknown'); mentions.push(x); }
          // "Multiple aneurysms, the largest at the basilar tip": the superlative names one of them with its own location (EN-SUPERLATIVE, ALA2-13)
          const sup = h.plural && h.countable && !linked.length ? text.slice(h.end, nextHeadStart).match(/^\s*,?\s*(?:the\s+)?(largest|biggest|dominant|smallest)(?:\s+(?:one|aneurysm))?\s+(?:(?:is|being)\s+)?(?:located\s+)?(?:at|of|in|on|along|arising\s+from|involving)\s+(?:the\s+)?/i) : null;
          if (sup) {
            const sS = h.end + sup.index + sup[0].toLowerCase().indexOf(sup[1].toLowerCase()); const loc = locs.find((l) => l.start === h.end + sup.index + sup[0].length);
            if (loc) { seq++; mentions.push(Object.assign({}, base, { mentionId: `${reportId}-M${seq}`, span: { start: sS, end: sS + sup[1].length }, raw: sup[1], headRule: 'EN-SUPERLATIVE', plural: false, countStated: null, countWord: '', refersToAll: false, location: loc, linkRule: 'EN-LOC-SUPERLATIVE', flags: base.flags.concat('one_of_several') })); }
          }
        });
      }
    }
    // "Two left MCA aneurysms: a 3 mm M1 aneurysm and a 5 mm bifurcation aneurysm": when the same sentence goes on to
    // describe at least as many aneurysms on that artery, the count phrase is a heading for them, not extra aneurysms.
    const countHeads = new Map();
    for (const m of mentions) if ((m.flags || []).includes('same_location_count')) { const k = m.span.start; if (!countHeads.has(k)) countHeads.set(k, []); countHeads.get(k).push(m); }
    const drop = new Set();
    for (const copies of countHeads.values()) {
      const c = copies[0]; if (!c.location) continue;
      // "Two right MCA aneurysms: ... and a bifurcation aneurysm": a later head in the same sentence with no location of its
      // own, right after a bare segment word, takes that segment on the count phrase's artery and side (Phase 7 A8).
      for (const x of mentions) {
        if (x.sentenceIdx !== c.sentenceIdx || x.span.start <= c.span.end || x.location || !x.countable || (x.flags || []).includes('same_location_count')) continue;
        const before = text.slice(c.span.end, x.span.start).match(/(?:^|[\s,;:(])(?:an?\s+|the\s+)?((?:[A-Za-z][\w-]*\s+){0,1}[A-Za-z0-9][\w-]*(?:\s+segment)?)\s*$/);
        if (!before) continue;
        const loc = (AN.locate(`${c.location.artery} ${before[1]}`) || [])[0];
        if (!loc || loc.artery !== c.location.artery || loc.specificity !== 'segment' || !loc.segment) continue;
        // FA-7: a side written in the item itself ("a left bifurcation aneurysm") wins over the count phrase
        const item = text.slice(c.span.end, x.span.start).split(/[,;:]|\band\b/i).pop();
        const ownSide = /\bright\b/i.test(item) && !/\bleft\b/i.test(item) ? 'R' : /\bleft\b/i.test(item) && !/\bright\b/i.test(item) ? 'L' : null;
        x.location = Object.assign({}, loc, { start: x.span.start - before[1].length - (text.slice(0, x.span.start).length - text.slice(0, x.span.start).trimEnd().length), end: x.span.start, raw: before[1], side: ownSide || c.location.side, sideRule: ownSide ? 'AN-SIDE-ITEM' : 'AN-SIDE-FROM-COUNT', rules: loc.rules.concat('AN-SEG-FROM-COUNT'), flags: loc.flags.filter((f) => f !== 'side_unknown' || (!ownSide && c.location.side === 'unknown')) });
        x.flags = (x.flags || []).filter((f) => f !== 'location_unknown' && f !== 'which_aneurysm_unclear').concat('location_from_count_phrase');
      }
      // FA-7: a count phrase with no side ("Two MCA aneurysms: a right ... and a left ...") takes items of either side
      const sided = ['R', 'L'].includes(c.location.side);
      const listed = mentions.filter((x) => x.sentenceIdx === c.sentenceIdx && x.span.start > c.span.end && x.countable && !(x.flags || []).includes('same_location_count'));
      const later = listed.filter((x) => x.location && x.location.artery === c.location.artery && (!sided || x.location.side === c.location.side || x.location.side === 'unknown'));
      if (later.length < copies.length) {
        // FA-7: the list names as many aneurysms as the count, but not all on that artery or with a segment
        // ("... an M1 aneurysm and a second aneurysm", "... an M1 aneurysm and a basilar tip aneurysm"). The count phrase is a
        // heading; each listed aneurysm keeps its own record and goes to review, so nothing is merged or invented silently.
        if (!later.length || listed.length < copies.length) continue;
        for (const x of listed) x.flags = (x.flags || []).filter((f) => f !== 'count_list_mismatch').concat('count_list_mismatch');
      }
      for (const x of later) if (x.location.side === 'unknown' && ['R', 'L'].includes(c.location.side)) { x.location = Object.assign({}, x.location, { side: c.location.side, sideRule: 'AN-SIDE-FROM-COUNT', flags: x.location.flags.filter((f) => f !== 'side_unknown') }); x.flags = x.flags.filter((f) => f !== 'side_unknown').concat('side_from_count_phrase'); }
      c.flags = c.flags.filter((f) => f !== 'same_location_count').concat('count_described_below'); c.countHeading = true;
      for (const x of copies.slice(1)) drop.add(x);
    }
    const kept = mentions.filter((m) => !drop.has(m));
    // "aneurysm" written twice for one aneurysm in one phrase ("aneurysm ... aneurysm sac") is rare; we keep both.
    return { mentions: kept, lesions: group(kept) };
  }

  // Which location phrases describe this head word. Before it ("right MCA bifurcation aneurysm") or after it
  // ("aneurysm arising from the right MCA"), within the clause and not past another head word.
  const LINK_AFTER = /^\s*(?:,\s*)?(?:(?:is|are|was|were)\s+)?(?:(?:again|also|still|now)\s+)?(?:(?:cannot|can\s*not|could\s+not)\s+be\s+(?:excluded|ruled\s+out)\s+|(?:is\s+)?(?:possible|possibly\s+present|suspected|not\s+excluded)\s+)?(?:(?:seen|noted|identified|present|demonstrated|located|arising|projecting|originating|measuring\s+[\d.\sxmc×-]+)\s+)?(?:at|of|from|in|on|along|involving|near|off|arising\s+from|projecting\s+from|located\s+at|at\s+the\s+level\s+of)\b[\s\S]*$/i;
  // "Aneurysm: 4 mm right MCA", "Two aneurysms: right MCA 3 mm and ...": a colon, maybe a size, then the location (EN-LOC-COLON)
  const SZ = '(?:(?:approximately|about|~)\\s*)?[\\d.,]+(?:\\s*(?:mm|cm))?(?:\\s*(?:x|×)\\s*[\\d.,]+(?:\\s*(?:mm|cm))?){0,2}\\s*(?:mm|cm)';
  const COLON_AFTER = new RegExp('^\\s*:\\s*(?:(?:an?\\s+)?' + SZ + '\\s+)?(?:(?:at|of|in|involving)\\s+)?(?:the\\s+)?(?:(?:right|left|bilateral)\\s+)?$', 'i');
  // "Aneurysm height 4 mm, width 3 mm, neck 2 mm, right MCA": only labelled sizes between the word and its location (EN-LOC-AFTER-SIZES)
  const SIZES_AFTER = new RegExp('^(?:\\s*,?\\s*(?:(?:height|width|neck|dome|length|depth|max(?:imal|imum)?(?:\\s+diameter)?|diameter|size|measuring|measures)\\s+(?:of\\s+)?)?' + SZ + ')+\\s*,\\s*(?:(?:at|of|in)\\s+)?(?:the\\s+)?(?:(?:right|left|bilateral)\\s+)?$', 'i');
  // between two locations joined to one plural head: "right MCA (4 mm) and left ICA", "right MCA 3 mm and left ICA"
  const CHAIN_GAP = new RegExp('^\\s*(?:\\(\\s*' + SZ + '\\s*\\)|' + SZ + ')?\\s*(?:,|,?\\s*and|&|\\/)\\s*(?:the\\s+)?(?:right|left|bilateral)?\\s*$', 'i');
  function linkLocations(text, h, locs, prevHeadEnd, nextHeadStart) {
    const before = locs.filter((l) => l.end <= h.start && l.start >= prevHeadEnd);
    const after = locs.filter((l) => l.start >= h.end && l.end <= nextHeadStart);
    const out = [];
    if (before.length) {
      const last = before[before.length - 1]; const gap = text.slice(last.end, h.start);
      if (gap.length <= 45 && !/[;.]|\b(?:and|or|with|but|without|no)\b/i.test(gap) && !/\b(?:stenosis|occlusion|plaque|dissection\s+of)\b/i.test(gap)) {
        // "right ICA and left MCA aneurysms": earlier phrases joined by "and" belong to a plural head
        const chain = [last];
        if (h.plural) for (let i = before.length - 2; i >= 0; i--) { const g = text.slice(before[i].end, chain[0].start); if (CHAIN_GAP.test(g)) chain.unshift(before[i]); else break; }
        for (const l of chain) out.push({ loc: l, rule: 'EN-LOC-BEFORE' });
        return out;
      }
    }
    if (after.length) {
      const first = after[0]; const gap = text.slice(h.end, first.start);
      const colon = COLON_AFTER.test(gap); const sizes = !colon && SIZES_AFTER.test(gap);
      if (gap.length <= 70 && (colon || sizes || (LINK_AFTER.test(gap + 'x') && !/[;.]/.test(gap.replace(/(\d)\.(\d)/g, '$1$2')) && !/\b(?:and|but|with)\b/i.test(gap.replace(/\bmeasuring\b[\s\S]*$/i, ''))))) {
        const chain = [first];
        if (h.plural) for (let i = 1; i < after.length; i++) { const g = text.slice(chain[chain.length - 1].end, after[i].start); if (CHAIN_GAP.test(g)) chain.push(after[i]); else break; }
        for (const l of chain) out.push({ loc: l, rule: colon ? 'EN-LOC-COLON' : sizes ? 'EN-LOC-AFTER-SIZES' : 'EN-LOC-AFTER' });
        return out;
      }
    }
    return out;
  }

  // Mentions that describe the same aneurysm inside one report. Only mentions of this exam's aneurysms are grouped
  // (present, uncertain, not seen now, recommendation); others are listed but stay out of lesions.
  const GROUPED = new Set(['present', 'uncertain', 'not-seen-now', 'recommendation', 'historical', 'post-treatment']);
  function group(mentions) {
    const lesions = []; const pending = [];
    const compatible = (L, m) => {
      const a = L.location, b = m.location; if (!a || !b) return false;
      if (a.artery !== b.artery) return false;
      if (a.side !== b.side && a.side !== 'unknown' && b.side !== 'unknown' && !(a.side === 'midline' || b.side === 'midline')) return false;
      if (a.segment && b.segment && a.segment !== b.segment) return false;
      if (a.branch && b.branch && a.branch !== b.branch) return false;
      return true;
    };
    for (const m of mentions) {
      if (!m.countable && m.kind !== 'infundibulum' && m.kind !== 'junctional dilatation') continue;
      if (!GROUPED.has(m.status)) continue;
      if (m.countHeading) { m.lesionId = null; continue; }
      if (!m.location || m.location.specificity === 'territory') { pending.push(m); continue; }
      if ((m.flags || []).includes('same_location_count') || m.splitFromBilateral) { lesions.push(newLesion(m)); continue; }
      const cands = lesions.filter((L) => L.kind === lesionKind(m) && compatible(L, m) && !L.fromCount);
      if (cands.length === 1) addTo(cands[0], m, 'EN-GRP-SAME-SITE');
      else if (cands.length > 1) { const exact = cands.filter((L) => AN.key(L.location) === AN.key(m.location)); if (exact.length === 1) addTo(exact[0], m, 'EN-GRP-SAME-SITE'); else { const L = newLesion(m); L.flags.push('may_duplicate_other_lesion'); lesions.push(L); } }
      else lesions.push(newLesion(m));
    }
    // refine: a lesion's location is its most specific mention
    for (const L of lesions) { const best = L.mentions.map((m) => m.location).filter(Boolean).sort((x, y) => spec(y) - spec(x) || (y.side !== 'unknown') - (x.side !== 'unknown'))[0]; if (best) L.location = best; }
    // sides that disagree for the same vessel inside one report: only when they are named in different sections
    // (for example right in the findings, left in the impression); right and left in one section are two aneurysms
    for (const L of lesions) for (const M of lesions) if (L !== M && L.location && M.location && L.location.artery === M.location.artery && (L.location.segment === M.location.segment) && ['R', 'L'].includes(L.location.side) && ['R', 'L'].includes(M.location.side) && L.location.side !== M.location.side && !L.mentions.concat(M.mentions).some((m) => m.splitFromBilateral) && !L.mentions.some((a) => M.mentions.some((b) => a.section === b.section))) { if (!L.flags.includes('other_side_same_vessel')) L.flags.push('other_side_same_vessel'); }
    // mentions with no location
    for (const m of pending) {
      const sameKind = lesions.filter((L) => L.kind === lesionKind(m));
      const another = m.anotherWord;
      if (m.refersToAll) {
        const nAn = lesions.filter((L) => L.kind === 'aneurysm').length;
        if (nAn > 1) { m.flags.push('refers_to_all'); m.lesionId = null; continue; }
        // "both/all/these aneurysms" with one or no located aneurysm in this report: the number is not clear
        m.flags.push('plural_count_unclear');
        if (nAn === 1) { m.flags.push('which_aneurysm_unclear'); m.lesionId = null; continue; }
      }
      if (sameKind.length === 1 && !another && !(m.plural && ((m.countStated || 0) > 1 || /^(?:multiple|several)$/.test(m.countWord || '')))) addTo(sameKind[0], m, sameKind[0].locationUnknown ? 'EN-GRP-UNLOCATED' : 'EN-GRP-ONLY-ONE');
      else if (!sameKind.length || another || (m.plural && /^(?:multiple|several)$/.test(m.countWord || ''))) { const N = newLesion(m); N.locationUnknown = true; if (another && sameKind.length) N.flags.push('may_duplicate_other_lesion'); lesions.push(N); }
      else { m.flags.push('which_aneurysm_unclear'); m.lesionId = null; }
    }
    // lesions are numbered in the order they are first written in the report (ALA2-13)
    lesions.sort((x, y) => Math.min(...x.mentions.map((m) => m.span.start)) - Math.min(...y.mentions.map((m) => m.span.start)));
    lesions.forEach((L, i) => {
      L.lesionId = `L${i + 1}`; for (const m of L.mentions) m.lesionId = L.lesionId;
      const st = L.mentions.map((m) => m.status);
      // "2 mm outpouching ..., which could represent a small aneurysm": the outpouching is present, but whether it is an
      // aneurysm is only possible; with no aneurysm word read as present, the lesion is a possible aneurysm (Phase 7 A11)
      const outpOnly = L.mentions.some((m) => m.kind === 'aneurysm' && m.status === 'uncertain') && !L.mentions.some((m) => m.kind === 'aneurysm' && m.status === 'present') && L.mentions.some((m) => m.kind === 'outpouching' && m.status === 'present');
      if (outpOnly) L.flags.push('outpouching_possible_aneurysm');
      L.status = outpOnly ? 'uncertain' : st.includes('present') ? 'present' : st.includes('post-treatment') ? 'post-treatment' : st.includes('not-seen-now') ? 'not-seen-now' : st.includes('uncertain') ? 'uncertain' : st.includes('historical') ? 'historical' : 'recommendation';
      const pres = L.mentions.filter((m) => m.status === L.status);
      L.certainty = pres.some((m) => m.certainty === 'explicit') ? 'explicit' : pres.some((m) => m.certainty === 'qualified') ? 'qualified' : 'unclear';
      if (L.status === 'present' && L.mentions.some((m) => m.status === 'uncertain')) L.flags.push('also_described_as_uncertain');
      L.counted = L.kind === 'aneurysm' && L.status === 'present';
      L.morphology = [...new Set(L.mentions.flatMap((m) => m.morphology))];
      L.treatedWords = [...new Set(L.mentions.map((m) => m.treatedWord).filter(Boolean))];
      if (!L.location) L.flags.push('location_unknown'); else if (L.location.side === 'unknown' && L.location.artery) L.flags.push('side_unknown');
      if (L.mentions.some((m) => (m.flags || []).includes('count_list_mismatch'))) L.flags.push('count_list_mismatch');
    });
    return lesions;
  }
  const spec = (l) => (l.specificity === 'segment' ? 2 : l.specificity === 'artery' ? 1 : 0);
  const lesionKind = (m) => (m.kind === 'infundibulum' ? 'infundibulum' : m.kind === 'junctional dilatation' ? 'junctional dilatation' : 'aneurysm');
  function newLesion(m) { const L = { kind: lesionKind(m), location: m.location && m.location.specificity !== 'territory' ? m.location : null, mentions: [], groupRules: [], flags: [], fromCount: (m.flags || []).includes('same_location_count') }; addTo(L, m, 'EN-GRP-NEW'); if (m.location && m.location.specificity === 'territory') L.territory = m.location.territory; return L; }
  function addTo(L, m, rule) { L.mentions.push(m); L.groupRules.push(rule); m.groupRule = rule; }

  const api = { VERSION, find, HEADS };
  ALA.entities = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
