/* ALA anatomy: arteries, segments and branches named in report text, with the side (laterality).
   Phase 2. Reads one clause at a time and returns location phrases with offsets into the original text.
   A side is taken only from words in the text (right, left, bilateral...). Midline structures (anterior communicating
   artery, basilar artery, vertebrobasilar junction) get side "midline" when no side is written. Otherwise a side that
   is not written is "unknown", never guessed. Every location says how specific it is and which rule produced it. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const VERSION = 'anatomy-1.1.0';
  const MIDLINE = new Set(['ACOM', 'Basilar', 'VBJ']);

  // Artery-level words. Each gives an artery, and some also a segment or branch. Rule ID AN-<id>.
  // Abbreviations are matched case-sensitively in capitals (with common spellings) so ordinary words are not taken.
  const W = (x) => new RegExp('\\b(?:' + x + ')\\b', 'gi'); // words: any case
  const C = (x) => new RegExp('\\b(?:' + x + ')\\b', 'g');  // abbreviations: as written
  const ART = '(?:\\s+arter(?:y|ies))?';
  const ARTERY = [
    ['ICA-PCOM', W('posterior\\s+communicating' + ART), 'ICA', 'PCOM', ''],
    ['ICA-PCOM', C('P-?COMM?A?|P-?Comm?A?|Pcomm?|p-?comm'), 'ICA', 'PCOM', ''],
    ['ICA-ACHA', W('anterior\\s+choroidal' + ART), 'ICA', 'AChA', ''],
    ['ICA-ACHA', C('AChA|ACHA'), 'ICA', 'AChA', ''],
    ['ICA-SHA', W('superior\\s+hypophyseal' + ART), 'ICA', 'superior hypophyseal', ''],
    ['ICA-OPH', W('para-?ophthalmic|carotid-ophthalmic|ophthalmic(?:\\s+(?:artery|segment))?'), 'ICA', 'ophthalmic', ''],
    // "paraclinoid aneurysm on the left": paraclinoid and supraclinoid name an ICA segment on their own (ALA2-24)
    ['ICA-CLINOID', W('paraclinoid|supraclinoid'), 'ICA', '$0', ''],
    ['ICA', W('internal\\s+carotid' + ART), 'ICA', '', ''],
    ['ICA', C('ICAs?'), 'ICA', '', ''],
    ['CAROTID', W('carotid' + ART), 'ICA', '', ''],
    ['ACOM', W('anterior\\s+communicating' + ART), 'ACOM', '', ''],
    ['ACOM', C('A-?COMM?A?|A-?Comm?A?|Acomm?|a-?comm'), 'ACOM', '', ''],
    ['MCA', W('middle\\s+cerebral' + ART), 'MCA', '', ''],
    ['MCA', C('MCAs?'), 'MCA', '', ''],
    ['MCA-SEG', /\bM([1-4])(?:\s+segment)?\b/g, 'MCA', 'M$1', ''],
    ['ACA', W('anterior\\s+cerebral' + ART), 'ACA', '', ''],
    ['ACA', C('ACAs?'), 'ACA', '', ''],
    ['ACA-SEG', /\bA([1-5])(?:\s+segment)?\b/g, 'ACA', 'A$1', ''],
    ['ACA-PERI', W('(?:pericallosal|callosomarginal)' + ART), 'ACA', '', '$0'],
    ['PCA', W('posterior\\s+cerebral' + ART), 'PCA', '', ''],
    ['PCA', C('PCAs?'), 'PCA', '', ''],
    ['PCA-SEG', /\bP([1-4])(?:\s+segment)?\b/g, 'PCA', 'P$1', ''],
    ['VBJ', W('vertebro-?basilar\\s+junction'), 'VBJ', '', ''],
    ['VBJ', C('VBJ'), 'VBJ', '', ''],
    ['BASILAR', W('basilar' + ART), 'Basilar', '', ''],
    ['SCA', W('superior\\s+cerebellar' + ART), 'SCA', '', ''],
    ['SCA', C('SCAs?'), 'SCA', '', ''],
    ['AICA', W('anterior\\s+inferior\\s+cerebellar' + ART), 'AICA', '', ''],
    ['AICA', C('AICAs?'), 'AICA', '', ''],
    ['PICA', W('posterior\\s+inferior\\s+cerebellar' + ART), 'PICA', '', ''],
    ['PICA', C('PICAs?'), 'PICA', '', ''],
    ['VA', W('vertebral' + ART), 'Vertebral', '', ''],
    ['VA', C('V4(?:\\s+segment)?'), 'Vertebral', 'V4', ''],
  ];
  // Segment words that need an artery next to them (a bare "bifurcation" is no location).
  const MODIFIER = [
    ['bifurcation', /\b(?:bifurcation|trifurcation)s?\b/gi],
    ['terminus', /\b(?:terminus|terminal\s+segment|terminal|carotid\s+terminus|T-junction)\b/gi],
    ['tip', /\b(?:tip|apex|top)\b/gi],
    ['trunk', /\b(?:trunk|mid-?basilar|midportion)\b/gi],
    ['origin', /\b(?:origin|origins)\b/gi],
    ['junction', /\bjunction\b/gi],
    ['genu', /\bgenu\b/gi],
    ['cavernous', /\bcavernous(?:\s+(?:segment|portion|part))?\b(?!\s+(?:sinus|malformation|hemangioma|haemangioma|angioma|cavernoma))/gi],
    ['petrous', /\bpetrous\s+(?:segment|portion|part|carotid|ICA|internal)\b|\bpetrous(?=\s+(?:right|left)?\s*(?:ICA|internal\s+carotid|carotid))/gi],
    ['clinoid', /\b(?:supraclinoid|paraclinoid|clinoid)\b/gi],
    ['cervical', /\bcervical(?=\s+(?:segment|portion|right|left|ICA|internal|carotid))/gi],
    ['communicating segment', /\bcommunicating\s+segment\b/gi],
  ];
  const TERRITORY = /\b(?:anterior|posterior)\s+circulation\b/gi;

  function findTokens(text, a, b) {
    const s = text.slice(a, b); const toks = [];
    for (const [id, re, artery, seg, branch] of ARTERY) {
      re.lastIndex = 0; let m;
      while ((m = re.exec(s))) {
        const segment = seg === '$0' ? m[0].toLowerCase() : seg.replace('$1', m[1] || ''); const br = branch === '$0' ? m[0].replace(/\s+arter(?:y|ies)$/i, '').toLowerCase() : branch;
        toks.push({ kind: 'artery', id, artery, segment, branch: br, start: a + m.index, end: a + m.index + m[0].length, raw: m[0], plural: /(?:arteries|[A-Z]{2,}s)$/.test(m[0]) });
      }
    }
    for (const [id, re] of MODIFIER) { re.lastIndex = 0; let m; while ((m = re.exec(s))) toks.push({ kind: 'modifier', id, start: a + m.index, end: a + m.index + m[0].length, raw: m[0] }); }
    TERRITORY.lastIndex = 0; { let m; while ((m = TERRITORY.exec(s))) toks.push({ kind: 'territory', id: m[0].toLowerCase(), start: a + m.index, end: a + m.index + m[0].length, raw: m[0] }); }
    // longest first, drop tokens inside other tokens
    toks.sort((x, y) => x.start - y.start || (y.end - y.start) - (x.end - x.start));
    const out = []; for (const t of toks) { const last = out[out.length - 1]; if (last && t.start < last.end) continue; out.push(t); }
    return out;
  }

  // Gaps allowed inside one location phrase.
  const GAP_MOD = /^[\s,\-–/]*(?:(?:of|at|the|to|near|from|in|on|level|artery|arteries|segment|portion|region|aspect|wall|its|right|left)[\s,\-–/]*)*$/i;
  const GAP_ART = /^\s*(?:[-–/]|\s*junction\s*(?:of|with)?\s*(?:the\s*)?|\s+at\s+the\s+(?:origin|junction)\s+of\s+(?:the\s+)?|\s+near\s+the\s+origin\s+of\s+(?:the\s+)?)\s*$/i;

  // Two arteries in one phrase (a junction): which one names the aneurysm site. Rule AN-JX-<pair>.
  function junction(arts) {
    const set = arts.map((t) => t.artery + (t.segment ? '/' + t.segment : ''));
    const has = (k) => arts.find((t) => t.artery === k || t.segment === k);
    if (arts.every((t) => t.artery === arts[0].artery)) { const seg = arts.find((t) => t.segment || t.branch); return { pick: seg || arts[0], rule: 'AN-JX-SAME' }; }
    if (has('PCOM') && has('ICA')) return { pick: has('PCOM'), rule: 'AN-JX-ICA-PCOM' };
    if (has('ACOM')) return { pick: has('ACOM'), rule: 'AN-JX-ACOM' };
    if (has('SCA') && has('Basilar')) return { pick: has('SCA'), rule: 'AN-JX-BA-SCA', segment: 'basilar junction' };
    if (has('PICA') && has('Vertebral')) return { pick: has('PICA'), rule: 'AN-JX-VA-PICA', segment: 'vertebral junction' };
    if (has('AICA') && has('Basilar')) return { pick: has('AICA'), rule: 'AN-JX-BA-AICA', segment: 'basilar junction' };
    if (has('PCA') && has('Basilar')) return { pick: has('Basilar'), rule: 'AN-JX-BA-PCA', segment: 'tip' };
    if (has('AChA') && has('ICA')) return { pick: has('AChA'), rule: 'AN-JX-ICA-ACHA' };
    if (has('ophthalmic') && has('ICA')) return { pick: has('ophthalmic'), rule: 'AN-JX-ICA-OPH' };
    if (has('MCA') && has('ICA')) return { pick: has('ICA'), rule: 'AN-JX-ICA-MCA', segment: 'terminus' };
    return { pick: arts[0], rule: 'AN-JX-UNRESOLVED', unresolved: set.join(' + ') };
  }

  // "mirror aneurysms" are a pair on both sides (ALA2-24)
  const SIDE_RE = /\b(right|left|rt|lt|bilateral(?:ly)?|both|mirror(?:-image)?)\b|(?:^|[\s(])([RL])(?=\.?\s*(?:ICA|MCA|ACA|PCA|A1|A2|M1|M2|P1|P2|PICA|AICA|SCA|PCOM|Pcomm|vertebral|carotid|internal|middle|anterior|posterior))/gi;
  function sideWord(w) { const x = w.toLowerCase(); if (x === 'right' || x === 'rt' || x === 'r') return 'R'; if (x === 'left' || x === 'lt' || x === 'l') return 'L'; return 'bilateral'; }

  // Side for a phrase: words between the previous phrase (or clause start) and this phrase, then words just after it.
  function sideFor(text, from, phrase, clauseEnd, nextStart) {
    const before = text.slice(from, phrase.start); const hits = []; let m; SIDE_RE.lastIndex = 0;
    const look = text.slice(from, phrase.end);
    while ((m = SIDE_RE.exec(look))) { if (from + m.index >= phrase.start) break; const w = m[1] || m[2]; if (m[2] && m[2] !== m[2].toUpperCase()) continue; hits.push({ side: sideWord(w), raw: w, start: from + m.index + (m[0].length - w.length) }); }
    // "right and left", "left and right" -> bilateral
    if (/\b(?:right|left)\s*(?:and|&|\/)\s*(?:right|left)\b/i.test(before.slice(-40))) { const h = hits[hits.length - 1]; return { side: 'bilateral', raw: before.slice(-40).match(/\b(?:right|left)\s*(?:and|&|\/)\s*(?:right|left)\b/i)[0], start: h ? h.start : phrase.start, rule: 'AN-SIDE-BOTH' }; }
    // inside the phrase ("A1-ACOM, left side")
    const inner = text.slice(phrase.start, phrase.end).match(/\b(right|left)\b/i);
    if (inner) return { side: sideWord(inner[1]), raw: inner[1], start: phrase.start + inner.index, rule: 'AN-SIDE-IN' };
    if (hits.length) { const h = hits[hits.length - 1]; const gap = text.slice(h.start + h.raw.length, phrase.start).replace(h.raw.length === 1 ? /^\./ : /(?!)/, ''); if (gap.length <= 45 && !/[;.]/.test(gap)) return Object.assign(h, { rule: 'AN-SIDE-BEFORE' }); }
    const after = text.slice(phrase.end, Math.min(clauseEnd, nextStart == null ? clauseEnd : nextStart, phrase.end + 30));
    const am = after.match(/^(?:\s+(?:artery|arteries|aneurysms?|segment))?(?:\s+(?:measuring\s+)?[\d.,]+\s*(?:mm|cm))?(?:\s*,\s*|\s*\(\s*|\s+on\s+the\s+|\s+)(right|left|bilateral(?:ly)?)(?:\s*(?:side|sided|\)))?\b/i);
    if (am) return { side: sideWord(am[1]), raw: am[1], start: phrase.end + am.index + am[0].toLowerCase().lastIndexOf(am[1].toLowerCase()), rule: 'AN-SIDE-AFTER' };
    return null;
  }

  // Location phrases in one clause [a, b).
  function locate(text, a, b) {
    const toks = findTokens(text, a, b); const groups = [];
    for (const t of toks) {
      const g = groups[groups.length - 1];
      if (g) {
        const gap = text.slice(g.end, t.start);
        const lastArt = g.tokens.filter((x) => x.kind === 'artery').pop();
        const okMod = (t.kind === 'modifier' || !lastArt || g.tokens[g.tokens.length - 1].kind === 'modifier') && t.kind !== 'territory' && GAP_MOD.test(gap) && gap.length <= 30 && !/\b(?:and|or)\b/i.test(gap);
        // "the junction of the right ICA and PCOM": two arteries joined by "and" after the word junction are one site (ALA2-24)
        const okJx = t.kind === 'artery' && lastArt && g.tokens.some((x) => x.kind === 'modifier' && x.id === 'junction' && x.start < lastArt.start) && /^\s*(?:and|with)\s+(?:the\s+)?$/i.test(gap);
        const okArt = t.kind === 'artery' && lastArt && (okJx || GAP_ART.test(gap) || (lastArt.artery === t.artery && (!!lastArt.segment !== !!t.segment) && GAP_MOD.test(gap) && gap.length <= 20 && !/\b(?:and|or)\b/i.test(gap)));
        if (okMod || okArt) { g.tokens.push(t); g.end = t.end; continue; }
      }
      groups.push({ start: t.start, end: t.end, tokens: [t] });
    }
    const out = [];
    groups.forEach((g, gi) => {
      const arts = g.tokens.filter((x) => x.kind === 'artery'); const mods = g.tokens.filter((x) => x.kind === 'modifier'); const terr = g.tokens.find((x) => x.kind === 'territory');
      if (!arts.length && !terr) return; // a segment word with no artery is not a location
      const loc = { start: g.start, end: g.end, raw: text.slice(g.start, g.end), artery: '', segment: '', branch: '', side: 'unknown', sideRaw: '', sideRule: '', specificity: 'none', rules: [], flags: [], plural: arts.some((x) => x.plural) };
      if (!arts.length) { loc.specificity = 'territory'; loc.territory = terr.id; loc.rules.push('AN-TERRITORY'); }
      else {
        let pick = arts[0]; let segFromJx = '';
        if (arts.length > 1) { const j = junction(arts); pick = j.pick; segFromJx = j.segment || ''; loc.rules.push(j.rule); if (j.unresolved) loc.flags.push('two_vessels'); }
        loc.artery = pick.artery; loc.segment = pick.segment || segFromJx; loc.branch = pick.branch || ''; loc.rules.push('AN-' + pick.id);
        if (!loc.segment && mods.length) {
          const m = mods[0].id; const A = loc.artery;
          const fit = { bifurcation: A === 'MCA' ? 'bifurcation' : A === 'ICA' ? 'terminus' : A === 'Basilar' ? 'tip' : 'bifurcation', terminus: A === 'Basilar' ? 'tip' : 'terminus', tip: A === 'Basilar' ? 'tip' : 'tip', trunk: 'trunk', origin: 'origin', junction: 'junction', genu: 'genu', cavernous: 'cavernous', petrous: 'petrous', clinoid: mods[0].raw.toLowerCase(), cervical: 'cervical', 'communicating segment': 'communicating' }[m];
          loc.segment = fit || ''; loc.rules.push('AN-MOD-' + m);
          if (pick.id === 'CAROTID' && m === 'bifurcation') { loc.artery = 'Carotid (neck)'; loc.segment = 'bifurcation'; loc.flags.push('extracranial'); loc.rules.push('AN-CCA-BIF'); }
          if (A === 'MCA' && /trifurcation/i.test(mods[0].raw)) loc.segment = 'trifurcation';
        }
        loc.specificity = loc.segment || loc.branch ? 'segment' : 'artery';
      }
      const prevEnd = gi ? groups[gi - 1].end : a; const nextStart = groups[gi + 1] ? groups[gi + 1].start : null;
      const sd = sideFor(text, prevEnd, loc, b, nextStart);
      if (sd) { loc.side = sd.side; loc.sideRaw = sd.raw; loc.sideStart = sd.start; loc.sideRule = sd.rule; }
      else if (MIDLINE.has(loc.artery)) { loc.side = 'midline'; loc.sideRule = 'AN-SIDE-MIDLINE'; }
      else { loc.sideRule = 'AN-SIDE-NONE'; if (loc.artery) loc.flags.push('side_unknown'); }
      if (MIDLINE.has(loc.artery) && sd && sd.side !== 'bilateral') loc.flags.push('side_on_midline_vessel');
      out.push(loc);
    });
    return out;
  }

  const SIDE_LABEL = { R: 'right', L: 'left', bilateral: 'both sides', midline: 'midline', unknown: 'side not stated' };
  function label(loc) {
    if (!loc) return 'location not stated';
    if (loc.specificity === 'territory') return `${loc.territory} (vessel not stated)`;
    const side = loc.side === 'R' ? 'right ' : loc.side === 'L' ? 'left ' : loc.side === 'bilateral' ? 'bilateral ' : '';
    const seg = loc.segment ? (loc.artery === 'ICA' && ['PCOM', 'AChA', 'ophthalmic', 'superior hypophyseal'].includes(loc.segment) ? ` (${loc.segment} segment)` : ` ${loc.segment}`) : '';
    return `${side}${loc.artery}${seg}${loc.branch ? ` (${loc.branch})` : ''}${loc.side === 'unknown' ? ', side not stated' : ''}`;
  }
  const key = (loc) => (loc && loc.artery ? [loc.side, loc.artery, loc.segment, loc.branch].join('|') : '');

  const api = { VERSION, locate, label, key, SIDE_LABEL, MIDLINE };
  ALA.anatomy = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
