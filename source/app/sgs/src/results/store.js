/* Result store. Runs an analysis on a toolkit table and keeps the result, frozen,
   with full provenance: which rows went in, which were left out and why, which
   method and algorithm version ran, and with what options. The renderer and code
   generator only read results; they never compute. The store holds results in
   memory only and writes nothing to browser storage or disk. */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  var req = typeof require !== 'undefined' ? require : null;
  if (!SGS.VERSION && req) req('../sgs.js');
  var U = SGS.util || req('../util/sha256.js');
  var A = SGS.data || req('../data/adapter.js');
  var Spec = SGS.spec || req('../spec/schema.js');
  var R = SGS.registry || req('./registry.js');

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(function (k) { deepFreeze(o[k]); }); }
    return o;
  }
  function filterPass(f, raw) {
    var x = A.isMissing(raw) ? null : raw, n = A.toNumber(raw), val = f.value;
    var a = (typeof val === 'number' && n !== null) ? n : (x === null ? null : String(x).trim());
    switch (f.op) {
      case '==': return a === val;
      case '!=': return a !== val;
      case '<': return a !== null && a < val;
      case '<=': return a !== null && a <= val;
      case '>': return a !== null && a > val;
      case '>=': return a !== null && a >= val;
      case 'in': return Array.isArray(val) && val.indexOf(a) >= 0;
      case 'notin': return Array.isArray(val) && val.indexOf(a) < 0;
    }
    return false;
  }

  function Store(opts) {
    opts = opts || {};
    this.clock = opts.clock || function () { return new Date().toISOString(); };
    this.results = {};
  }

  /* Run analysis on table. dataref must describe table (same fingerprint). */
  Store.prototype.compute = function (analysis, table, dataref) {
    var ctx = { datasets: {} };
    ctx.datasets[dataref.id] = dataref;
    var chk = Spec.validate(analysis, ctx);
    if (!chk.ok) { var e = new Error('analysis is not valid: ' + chk.errors.map(function (x) { return x.path + ' ' + x.msg; }).join('; ')); e.errors = chk.errors; throw e; }
    var fp = A.fingerprint(table).value;
    if (fp !== dataref.fingerprint.value) throw new Error('the table does not match its data description (fingerprints differ)');

    var m = R.METHODS[analysis.method], inputs = analysis.inputs, opts = analysis.options || {};
    var keys = A.rowKeys(table, dataref.rowKey);
    var colIdx = {}; table.cols.forEach(function (c, j) { colIdx[c] = j; });
    var reasons = {}, order = [], used = [];
    function exclude(reason, key) { if (!reasons[reason]) { reasons[reason] = []; order.push(reason); } reasons[reason].push(key); }
    var vec = {}; Object.keys(inputs).forEach(function (k) { vec[k] = []; });
    var roles = m.numeric.concat(m.levels).filter(function (k) { return k in inputs; });

    table.rows.forEach(function (row, i) {
      var filters = (analysis.view && analysis.view.filters) || [];
      for (var f = 0; f < filters.length; f++) {
        if (!filterPass(filters[f], row[colIdx[filters[f].column]])) { exclude('removed by filter: ' + filters[f].column + ' ' + filters[f].op + ' ' + JSON.stringify(filters[f].value), keys[i]); return; }
      }
      var rec = {};
      for (var r = 0; r < roles.length; r++) {
        var k = roles[r], col = inputs[k], raw = row[colIdx[col]];
        if (A.isMissing(raw)) { exclude(k + ' missing (' + col + ')', keys[i]); return; }
        if (m.numeric.indexOf(k) >= 0) {
          var n = A.toNumber(raw);
          if (n === null) { exclude(k + ' not a number (' + col + ')', keys[i]); return; }
          rec[k] = n;
        } else rec[k] = String(raw).trim();
      }
      var bad = m.check && m.check(rec);
      if (bad) { exclude(bad, keys[i]); return; }
      roles.forEach(function (k) { vec[k].push(rec[k]); });
      used.push(keys[i]);
    });

    var levels = {};
    m.levels.forEach(function (k) {
      if (!(k in inputs)) return;
      var c = dataref.columns.filter(function (c) { return c.name === inputs[k]; })[0];
      levels[k] = c && c.levels ? c.levels.slice() : null;
    });
    var warnings = [];
    var values = m.run(vec, opts, { levels: levels });
    (values.groups || values.fits || []).forEach(function (g) { if (g.error) warnings.push((g.group === null ? 'all rows' : 'group ' + g.group) + ': ' + g.error); });
    var exclusions = order.map(function (r) { return { reason: r, count: reasons[r].length, rowKeys: reasons[r] }; });
    var nEx = exclusions.reduce(function (a, e) { return a + e.count; }, 0);
    var specHash = U.hashObject(analysis);
    var result = {
      schema: 'sgs.result', schemaVersion: Spec.CURRENT,
      id: 'res_' + U.sha256(specHash + ':' + fp).slice(0, 16),
      analysisId: analysis.id, method: analysis.method, specHash: specHash, dataFingerprint: fp,
      values: values,
      provenance: {
        createdAt: this.clock(),
        app: 'SGS ' + SGS.VERSION.app, statsLibrary: 'sgs-stats ' + SGS.VERSION.stats,
        algorithmVersion: m.algorithmVersion, method: m.label, rReference: m.rReference,
        options: JSON.parse(JSON.stringify(opts)),
        rows: { in: table.rows.length, used: used.length, excluded: nEx, exclusions: exclusions },
        warnings: warnings
      },
      validation: { status: 'not yet validated against R' }
    };
    var chk2 = Spec.validate(result);
    if (!chk2.ok) throw new Error('internal: result failed its own schema: ' + JSON.stringify(chk2.errors));
    deepFreeze(result);
    this.results[result.id] = result;
    return result;
  };

  Store.prototype.get = function (id) { return this.results[id] || null; };

  /* A result is stale when the analysis settings or the data changed since it was made. */
  Store.prototype.isStale = function (result, analysis, dataref) {
    var why = [];
    if (U.hashObject(analysis) !== result.specHash) why.push('analysis settings changed');
    if (dataref.fingerprint.value !== result.dataFingerprint) why.push('data changed');
    return { stale: why.length > 0, why: why };
  };

  SGS.Store = Store;
  if (typeof module !== 'undefined' && module.exports) module.exports = Store;
})(typeof globalThis !== 'undefined' ? globalThis : this);
