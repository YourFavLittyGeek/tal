/* ALA text: report sections, sentences and clauses, each with character offsets into the original report text.
   Phase 2. Nothing here changes the text: every piece is a [start, end) range of the original string, and the
   piece's text is always original.slice(start, end). Rules are inspectable and versioned (VERSION below).
   Independent of every other clinical tool in TAL (decision D1): no code or rules from the Report text miner. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const VERSION = 'text-1.0.0';

  // Section headings, matched only when followed by a colon. Rule ID TX-SEC-<name>.
  const SECTIONS = [
    ['history', /^(?:clinical\s+)?(?:history|indications?|reason\s+for\s+(?:exam|examination|study|referral)|clinical\s+(?:information|indication|details|question))$/i],
    ['technique', /^(?:technique|protocol|procedures?(?:\s+performed)?|contrast|radiation\s+dose|dose)$/i],
    ['comparison', /^(?:comparisons?|prior\s+(?:studies|study|exams?|examinations?|imaging))$/i],
    ['findings', /^(?:findings|description)$/i],
    ['impression', /^(?:impressions?|conclusions?|summary|opinion|interpretation)$/i],
    ['recommendation', /^(?:recommendations?|follow[- ]?up\s+recommendations?)$/i],
    ['addendum', /^addendum$/i],
  ];
  const SECTION_ROLE = { history: 'indication', technique: 'technique', comparison: 'comparison', findings: 'finding', impression: 'finding', recommendation: 'recommendation', addendum: 'finding', unlabelled: 'finding' };

  function sectionOf(label) {
    for (const [name, re] of SECTIONS) if (re.test(label)) return name;
    return null;
  }

  // Finds "LABEL:" headings. A heading counts when it starts a line, follows the end of a sentence, or is written in capitals.
  function findHeadings(text) {
    const out = []; const re = /((?:[A-Za-z]+[ \t/-]+){0,3}[A-Za-z]+)[ \t]*:/g; let m;
    while ((m = re.exec(text))) {
      const words = m[1].split(/[ \t/-]+/); let found = null;
      for (let k = words.length; k >= 1 && !found; k--) {
        const sub = words.slice(words.length - k).join(' ');
        const name = sectionOf(sub); if (!name) continue;
        // locate the start of this suffix inside the match
        let s = m.index + m[1].length; let left = k;
        const part = m[1];
        // walk back k words
        let i = part.length;
        while (left > 0 && i > 0) { while (i > 0 && /[ \t/-]/.test(part[i - 1])) i--; while (i > 0 && !/[ \t/-]/.test(part[i - 1])) i--; left--; }
        s = m.index + i;
        const before = text.slice(Math.max(0, s - 3), s); const lineStart = s === 0 || /(^|\n)[ \t]*$/.test(text.slice(Math.max(0, s - 40), s));
        const afterSentence = /[.!?;][ \t]*$/.test(before) || /[.!?;][ \t]+$/.test(text.slice(Math.max(0, s - 6), s));
        const caps = text.slice(s, m.index + m[1].length) === text.slice(s, m.index + m[1].length).toUpperCase();
        if (lineStart || afterSentence || caps) found = { name, start: s, labelEnd: m.index + m[1].length, end: m.index + m[0].length, label: text.slice(s, m.index + m[1].length), rule: 'TX-SEC-' + name };
      }
      if (found) out.push(found);
    }
    return out;
  }

  const ABBREV = new Set(['e.g', 'i.e', 'eg', 'ie', 'approx', 'vs', 'dr', 'mr', 'mrs', 'ms', 'fig', 'figs', 'no', 'nos', 'pt', 'st', 'sr', 'jr', 'ca', 'cf', 'al', 'resp', 'incl', 'max', 'min', 'est', 'ser', 'img', 'im', 'sag', 'cor', 'ax']);
  const LIST_MARK = /^[ \t]*(?:\d{1,2}[.)]|[-*•‣◦]|\([a-z0-9]\))[ \t]+/i;

  // Splits one body range [a, b) into sentences. Returns [{start, end}] with whitespace and list markers trimmed off.
  function splitBody(text, a, b) {
    const cuts = []; let s = a;
    const push = (e) => { cuts.push([s, e]); s = e; };
    for (let i = a; i < b; i++) {
      const c = text[i];
      if (c === '\n') {
        // blank line, a list item or a heading-like line after this newline, or a line ending in punctuation, ends the sentence
        const rest = text.slice(i + 1, Math.min(b, i + 40)); const prev = text.slice(s, i).replace(/[ \t]+$/, '');
        if (/^[ \t]*\n/.test(rest) || LIST_MARK.test(rest) || /[.:;!?]$/.test(prev)) { push(i + 1); }
        continue;
      }
      if (c === '.' || c === '!' || c === '?') {
        const next = text.slice(i + 1, Math.min(b, i + 4));
        if (i + 1 < b && !/^[ \t\n]/.test(next)) continue; // 4.5, e.g.x, mid-word
        const tok = (text.slice(s, i).match(/([A-Za-z.]+)$/) || [])[1] || '';
        if (c === '.' && ABBREV.has(tok.toLowerCase().replace(/\.$/, ''))) continue;
        if (c === '.' && /^[A-Z]$/.test(tok)) continue; // initials such as "R."
        if (c === '.' && /^[ \t]*\d{1,2}$/.test(text.slice(s, i))) continue; // "1." list number at sentence start
        const after = text.slice(i + 1, b).match(/^[ \t\n]*(\S)/);
        if (after && /[a-z]/.test(after[1])) continue; // "approx. 4 mm", lower-case continuation
        push(i + 1);
      }
    }
    if (s < b) push(b);
    const out = [];
    for (let [x, y] of cuts) {
      while (x < y && /\s/.test(text[x])) x++;
      const lm = text.slice(x, y).match(LIST_MARK); if (lm) x += lm[0].length;
      while (y > x && /\s/.test(text[y - 1])) y--;
      if (y > x && /[A-Za-z0-9]/.test(text.slice(x, y))) out.push({ start: x, end: y });
    }
    return out;
  }

  // Splits a whole report. Returns { sections, sentences } with offsets into `text`.
  function split(text) {
    const t = String(text == null ? '' : text);
    const heads = findHeadings(t);
    const sections = []; let pos = 0; let cur = 'unlabelled';
    const bodies = [];
    for (const h of heads) {
      if (h.start > pos) bodies.push({ name: cur, start: pos, end: h.start });
      sections.push({ name: h.name, label: h.label, headStart: h.start, headEnd: h.end, rule: h.rule });
      cur = h.name; pos = h.end;
    }
    bodies.push({ name: cur, start: pos, end: t.length });
    const sentences = [];
    for (const bd of bodies) for (const r of splitBody(t, bd.start, bd.end)) sentences.push({ idx: sentences.length, section: bd.name, role: SECTION_ROLE[bd.name] || 'finding', start: r.start, end: r.end, text: t.slice(r.start, r.end) });
    for (let i = 0; i < sections.length; i++) { const nx = sections[i + 1]; sections[i].end = nx ? nx.headStart : t.length; }
    return { version: VERSION, sections, sentences };
  }

  // Clause ranges inside a sentence (absolute offsets). Context words (negation, uncertainty...) reach only within their clause.
  const CLAUSE_BREAK = /;|,?\s+(?:but|however|although|though|whereas|except|apart from|aside from|other than|which|while)\b|,\s+(?:and\s+)?(?:there is|there are|there has been)\b/gi;
  function clauses(sentence) {
    const out = []; const s = sentence.text; let last = 0; let m; CLAUSE_BREAK.lastIndex = 0;
    while ((m = CLAUSE_BREAK.exec(s))) { if (m.index > last) out.push({ start: sentence.start + last, end: sentence.start + m.index }); last = m.index; if (m[0].length === 0) CLAUSE_BREAK.lastIndex++; }
    out.push({ start: sentence.start + last, end: sentence.end });
    return out.filter((c) => c.end > c.start);
  }

  const api = { VERSION, SECTIONS, SECTION_ROLE, split, clauses, findHeadings };
  ALA.text = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
