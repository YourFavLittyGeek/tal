/* Text measurement from the bundled fonts' own advance widths, so layout is the
   same in Node tests, in every browser and in exported SVG. No kerning is applied;
   SVG text is drawn with font-kerning: none to match. Characters a font does not
   cover are reported in `missing` and measured with the font's .notdef width. */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  var DATA = SGS.fontMetrics || (typeof require !== 'undefined' ? require('../../fonts/font-metrics.json') : null);
  if (!DATA) throw new Error('font metrics are not loaded');

  function font(family, weight) {
    var f = DATA.fonts[(family || 'Arimo') + '-' + (weight >= 600 ? 700 : 400)];
    if (!f) throw new Error('no bundled font ' + family + ' ' + weight + '; bundled: ' + Object.keys(DATA.fonts).join(', '));
    return f;
  }

  /* opts: { family: 'Arimo' | 'Tinos', weight: 400 | 700, size: font size in px or pt } */
  function measure(text, opts) {
    opts = opts || {};
    var f = font(opts.family, opts.weight || 400), size = opts.size == null ? 12 : opts.size;
    var units = 0, missing = [];
    for (var ch of String(text)) {
      var cp = ch.codePointAt(0), a = f.advances[cp];
      if (a === undefined) { a = f.notdefAdvance; if (missing.indexOf(ch) < 0) missing.push(ch); }
      units += a;
    }
    var k = size / f.unitsPerEm;
    return { width: units * k, ascent: f.ascender * k, descent: -f.descender * k,
      lineHeight: (f.ascender - f.descender + f.lineGap) * k,
      capHeight: f.capHeight == null ? null : f.capHeight * k, missing: missing };
  }
  function covers(text, opts) { return measure(text, opts).missing.length === 0; }

  SGS.text = { measure: measure, covers: covers, families: ['Arimo', 'Tinos'] };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS.text;
})(typeof globalThis !== 'undefined' ? globalThis : this);
