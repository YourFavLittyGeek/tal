/* SGS namespace and versions. Every SGS file attaches to globalThis.SGS so the
   same files run in Node (tests) and in the browser (inlined by the build). */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  SGS.VERSION = {
    app: '0.1.0-phase1',
    stats: '0.1.0',
    schema: '1.0.0'
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS;
})(typeof globalThis !== 'undefined' ? globalThis : this);
