/* Spec schemas, validator and migrate step for the Scientific Graphics Studio.
   Five document kinds share one envelope { schema, schemaVersion, id }:
     sgs.dataref      what a figure reads (made by the data adapter)
     sgs.figure       one plot: data reference, view, layers, facets, labels, size
     sgs.analysis     one computation request: method, inputs, options
     sgs.result       one stored computation output with provenance (made by the store)
     sgs.composition  a multi-panel figure made of figures
   validate(doc, ctx) checks structure first, then meaning against ctx
   ({ datasets: {id: dataref}, results: {id: result}, figures: {id: figure},
      analyses: {id: analysis} }). It returns { ok, errors: [{path, msg}], warnings }.
   It never changes the document. */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  if (!SGS.util && typeof require !== 'undefined') require('../util/sha256.js');
  var CURRENT = '1.0.0';
  var KINDS = ['sgs.dataref', 'sgs.figure', 'sgs.analysis', 'sgs.result', 'sgs.composition'];
  var ROLES = ['continuous', 'binary', 'date', 'categorical', 'id', 'empty'];
  var ID_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;

  /* Geoms built so far. Each lists the aesthetics it needs, which it may take, and
     which column roles each one accepts. */
  var GEOMS = {
    point:     { required: ['x', 'y'], optional: ['colour', 'shape', 'group'],
                 roles: { x: ['continuous', 'date'], y: ['continuous'], colour: ['categorical', 'binary'], shape: ['categorical', 'binary'], group: ['categorical', 'binary'] } },
    boxplot:   { required: ['x', 'y'], optional: ['fill', 'colour'], method: 'box_stats',
                 roles: { x: ['categorical', 'binary'], y: ['continuous'], fill: ['categorical', 'binary'], colour: ['categorical', 'binary'] },
                 params: { coef: 'number', notch: 'boolean', varwidth: 'boolean', outliers: 'boolean' } },
    smooth_lm: { required: ['x', 'y'], optional: ['colour', 'group'], method: 'lm_simple',
                 roles: { x: ['continuous'], y: ['continuous'], colour: ['categorical', 'binary'], group: ['categorical', 'binary'] },
                 params: { se: 'boolean', level: 'level' } },
    km:        { required: ['time', 'event'], optional: ['strata'], method: 'km',
                 roles: { time: ['continuous'], event: ['binary'], strata: ['categorical', 'binary'] },
                 params: { confInt: 'boolean', confType: ['log', 'log-log', 'plain'], level: 'level', riskTable: 'boolean', censorMarks: 'boolean', riskTimes: 'numbers' } },
    text:      { required: [], optional: [], roles: {} },
    bracket:   { required: [], optional: [], roles: {} }
  };
  var METHODS = {
    box_stats: { inputs: { y: ['continuous'], group: ['categorical', 'binary'] }, required: ['y'], options: { coef: 'number' } },
    lm_simple: { inputs: { x: ['continuous'], y: ['continuous'], group: ['categorical', 'binary'] }, required: ['x', 'y'], options: { level: 'level', gridN: 'int' } },
    km:        { inputs: { time: ['continuous'], event: ['binary'], strata: ['categorical', 'binary'] }, required: ['time', 'event'], options: { confType: ['log', 'log-log', 'plain'], level: 'level', riskTimes: 'numbers' } }
  };
  var UNITS = ['mm', 'cm', 'in', 'px'];
  var FONTS = ['Arimo', 'Tinos'];

  function V(ctx) { this.errors = []; this.warnings = []; this.ctx = ctx || {}; }
  V.prototype.err = function (path, msg) { this.errors.push({ path: path, msg: msg }); };
  V.prototype.warn = function (path, msg) { this.warnings.push({ path: path, msg: msg }); };

  function isObj(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }
  function type(v) { return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v; }

  /* Unknown keys are errors, so typos ("colur") are caught instead of ignored. */
  function keys(v, obj, path, allowed) {
    Object.keys(obj).forEach(function (k) { if (allowed.indexOf(k) < 0) v.err(path + '.' + k, 'unknown field "' + k + '"'); });
  }
  function need(v, obj, path, k, t) {
    if (!(k in obj) || obj[k] === undefined) { v.err(path + '.' + k, 'required field "' + k + '" is missing'); return false; }
    return check(v, obj[k], path + '.' + k, t);
  }
  function opt(v, obj, path, k, t) { return (k in obj && obj[k] !== undefined) ? check(v, obj[k], path + '.' + k, t) : true; }
  function check(v, val, path, t) {
    if (Array.isArray(t)) { if (t.indexOf(val) < 0) { v.err(path, 'must be one of ' + t.join(', ') + ' (got ' + JSON.stringify(val) + ')'); return false; } return true; }
    switch (t) {
      case 'string': if (typeof val !== 'string' || !val.length) { v.err(path, 'must be non-empty text'); return false; } return true;
      case 'text': if (typeof val !== 'string') { v.err(path, 'must be text'); return false; } return true;
      case 'id': if (typeof val !== 'string' || !ID_RE.test(val)) { v.err(path, 'must be an id: a letter, then letters, digits, _ . or -, at most 64'); return false; } return true;
      case 'number': if (typeof val !== 'number' || !isFinite(val)) { v.err(path, 'must be a finite number'); return false; } return true;
      case 'positive': if (typeof val !== 'number' || !(val > 0) || !isFinite(val)) { v.err(path, 'must be a number above 0'); return false; } return true;
      case 'int': if (!Number.isInteger(val) || val < 1) { v.err(path, 'must be a whole number of 1 or more'); return false; } return true;
      case 'count': if (!Number.isInteger(val) || val < 0) { v.err(path, 'must be a whole number of 0 or more'); return false; } return true;
      case 'level': if (typeof val !== 'number' || !(val > 0 && val < 1)) { v.err(path, 'must be a confidence level between 0 and 1, such as 0.95'); return false; } return true;
      case 'boolean': if (typeof val !== 'boolean') { v.err(path, 'must be true or false'); return false; } return true;
      case 'object': if (!isObj(val)) { v.err(path, 'must be an object'); return false; } return true;
      case 'array': if (!Array.isArray(val)) { v.err(path, 'must be a list'); return false; } return true;
      case 'numbers': if (!Array.isArray(val) || !val.every(function (x) { return typeof x === 'number' && isFinite(x); })) { v.err(path, 'must be a list of numbers'); return false; } return true;
      case 'strings': if (!Array.isArray(val) || !val.every(function (x) { return typeof x === 'string'; })) { v.err(path, 'must be a list of text values'); return false; } return true;
      case 'hash': if (typeof val !== 'string' || !/^[0-9a-f]{64}$/.test(val)) { v.err(path, 'must be a 64-character sha256 hex value'); return false; } return true;
      default: throw new Error('schema bug: unknown type ' + t);
    }
  }
  function envelope(v, doc, kind) {
    if (!isObj(doc)) { v.err('$', 'a spec must be a JSON object (got ' + type(doc) + ')'); return false; }
    if (doc.schema !== kind) { v.err('$.schema', 'must be "' + kind + '"'); return false; }
    if (doc.schemaVersion !== CURRENT) {
      v.err('$.schemaVersion', doc.schemaVersion === undefined ? 'is missing' :
        'version ' + JSON.stringify(doc.schemaVersion) + ' is not ' + CURRENT + '; run migrate() first if it is an older version');
      return false;
    }
    need(v, doc, '$', 'id', 'id');
    return true;
  }
  function fingerprintObj(v, fp, path) {
    if (!check(v, fp, path, 'object')) return;
    keys(v, fp, path, ['algo', 'canonical', 'value']);
    need(v, fp, path, 'algo', ['sha256']); need(v, fp, path, 'canonical', ['sgs-table-v1']); need(v, fp, path, 'value', 'hash');
  }

  /* ---------- structure ---------- */
  function sDataref(v, d) {
    keys(v, d, '$', ['schema', 'schemaVersion', 'id', 'origin', 'fingerprint', 'nRows', 'rowKey', 'columns']);
    if (need(v, d, '$', 'origin', 'object')) {
      keys(v, d.origin, '$.origin', ['kind', 'name', 'step']);
      need(v, d.origin, '$.origin', 'kind', ['toolkit-table', 'file', 'synthetic']);
    }
    if ('fingerprint' in d) fingerprintObj(v, d.fingerprint, '$.fingerprint'); else v.err('$.fingerprint', 'required field "fingerprint" is missing');
    need(v, d, '$', 'nRows', 'count');
    need(v, d, '$', 'rowKey', 'string');
    if (need(v, d, '$', 'columns', 'array')) {
      var seen = {};
      d.columns.forEach(function (c, i) {
        var p = '$.columns[' + i + ']';
        if (!check(v, c, p, 'object')) return;
        keys(v, c, p, ['name', 'role', 'detectedRole', 'nMissing', 'nNonNumeric', 'levels', 'coding', 'label', 'unit', 'repeats', 'hasTime']);
        if (need(v, c, p, 'name', 'string')) { if (seen[c.name]) v.err(p + '.name', 'duplicate column "' + c.name + '"'); seen[c.name] = 1; }
        need(v, c, p, 'role', ROLES); need(v, c, p, 'nMissing', 'count'); opt(v, c, p, 'nNonNumeric', 'count');
        opt(v, c, p, 'levels', 'strings'); opt(v, c, p, 'label', 'text'); opt(v, c, p, 'unit', 'text');
        if (c.role === 'categorical' && !Array.isArray(c.levels)) v.err(p + '.levels', 'a categorical column needs its levels');
      });
    }
  }
  function sView(v, view, path) {
    if (!check(v, view, path, 'object')) return;
    keys(v, view, path, ['filters', 'missing']);
    opt(v, view, path, 'missing', ['complete-case']);
    if (opt(v, view, path, 'filters', 'array')) view.filters.forEach(function (f, i) {
      var p = path + '.filters[' + i + ']';
      if (!check(v, f, p, 'object')) return;
      keys(v, f, p, ['column', 'op', 'value']);
      need(v, f, p, 'column', 'string'); need(v, f, p, 'op', ['==', '!=', '<', '<=', '>', '>=', 'in', 'notin']);
      if (!('value' in f)) v.err(p + '.value', 'required field "value" is missing');
    });
  }
  function sFigure(v, f) {
    keys(v, f, '$', ['schema', 'schemaVersion', 'id', 'title', 'dataRef', 'view', 'layers', 'facets', 'labels', 'theme', 'size', 'annotations']);
    opt(v, f, '$', 'title', 'text');
    if (need(v, f, '$', 'dataRef', 'object')) {
      keys(v, f.dataRef, '$.dataRef', ['datasetId', 'fingerprint']);
      need(v, f.dataRef, '$.dataRef', 'datasetId', 'id');
      if ('fingerprint' in f.dataRef) fingerprintObj(v, f.dataRef.fingerprint, '$.dataRef.fingerprint');
      else v.err('$.dataRef.fingerprint', 'required field "fingerprint" is missing');
    }
    if ('view' in f) sView(v, f.view, '$.view');
    if (need(v, f, '$', 'layers', 'array')) {
      if (!f.layers.length) v.err('$.layers', 'a figure needs at least one layer');
      var ids = {};
      f.layers.forEach(function (l, i) {
        var p = '$.layers[' + i + ']';
        if (!check(v, l, p, 'object')) return;
        keys(v, l, p, ['id', 'geom', 'aes', 'params', 'resultRef']);
        if (need(v, l, p, 'id', 'id')) { if (ids[l.id]) v.err(p + '.id', 'duplicate layer id "' + l.id + '"'); ids[l.id] = 1; }
        if (!need(v, l, p, 'geom', Object.keys(GEOMS))) return;
        var g = GEOMS[l.geom];
        if (need(v, l, p, 'aes', 'object')) {
          var allowed = g.required.concat(g.optional);
          Object.keys(l.aes).forEach(function (a) {
            if (allowed.indexOf(a) < 0) v.err(p + '.aes.' + a, 'geom "' + l.geom + '" does not take "' + a + '" (it takes ' + (allowed.join(', ') || 'none') + ')');
            else check(v, l.aes[a], p + '.aes.' + a, 'string');
          });
          g.required.forEach(function (a) { if (!(a in l.aes)) v.err(p + '.aes.' + a, 'geom "' + l.geom + '" needs "' + a + '"'); });
        }
        if ('params' in l && check(v, l.params, p + '.params', 'object')) {
          var ps = g.params || {};
          Object.keys(l.params).forEach(function (k) {
            if (!(k in ps)) v.err(p + '.params.' + k, 'geom "' + l.geom + '" has no setting "' + k + '"');
            else check(v, l.params[k], p + '.params.' + k, ps[k]);
          });
        }
        if ('resultRef' in l) { check(v, l.resultRef, p + '.resultRef', 'id'); if (!g.method) v.err(p + '.resultRef', 'geom "' + l.geom + '" does not draw a computed result'); }
      });
    }
    if ('facets' in f && check(v, f.facets, '$.facets', 'object')) {
      keys(v, f.facets, '$.facets', ['rows', 'cols', 'scales']);
      opt(v, f.facets, '$.facets', 'rows', 'string'); opt(v, f.facets, '$.facets', 'cols', 'string');
      opt(v, f.facets, '$.facets', 'scales', ['fixed', 'free', 'free_x', 'free_y']);
      if (!f.facets.rows && !f.facets.cols) v.err('$.facets', 'facets need rows, cols or both');
    }
    if ('labels' in f && check(v, f.labels, '$.labels', 'object')) {
      keys(v, f.labels, '$.labels', ['title', 'subtitle', 'x', 'y', 'caption', 'legend']);
      Object.keys(f.labels).forEach(function (k) { check(v, f.labels[k], '$.labels.' + k, 'text'); });
    }
    if ('theme' in f && check(v, f.theme, '$.theme', 'object')) {
      keys(v, f.theme, '$.theme', ['base', 'fontFamily', 'baseSize', 'legendPosition']);
      opt(v, f.theme, '$.theme', 'base', ['classic', 'bw', 'minimal']);
      opt(v, f.theme, '$.theme', 'fontFamily', FONTS);
      opt(v, f.theme, '$.theme', 'baseSize', 'positive');
      opt(v, f.theme, '$.theme', 'legendPosition', ['right', 'bottom', 'top', 'left', 'none']);
    }
    if (need(v, f, '$', 'size', 'object')) sSize(v, f.size, '$.size');
    if ('annotations' in f && check(v, f.annotations, '$.annotations', 'array')) {
      f.annotations.forEach(function (a, i) {
        var p = '$.annotations[' + i + ']';
        if (!check(v, a, p, 'object')) return;
        keys(v, a, p, ['id', 'kind', 'text', 'resultRef', 'field', 'manual', 'x', 'y', 'from', 'to', 'layer']);
        need(v, a, p, 'id', 'id'); need(v, a, p, 'kind', ['text', 'bracket']);
        opt(v, a, p, 'text', 'text'); opt(v, a, p, 'manual', 'boolean'); opt(v, a, p, 'field', 'string');
        if ('resultRef' in a) check(v, a.resultRef, p + '.resultRef', 'id');
        /* A number shown on a figure must come from a stored result, or be marked as typed by hand. */
        if (!('resultRef' in a) && a.manual !== true) v.err(p, 'an annotation needs a resultRef, or manual: true if its text was typed by hand');
        if ('resultRef' in a && a.manual === true) v.err(p, 'an annotation cannot be both computed (resultRef) and manual');
        if ('resultRef' in a && !('field' in a)) v.err(p + '.field', 'say which result value to show, such as "coefficients.x.p"');
      });
    }
  }
  function sSize(v, s, p) {
    keys(v, s, p, ['width', 'height', 'unit', 'dpi']);
    need(v, s, p, 'width', 'positive'); need(v, s, p, 'height', 'positive'); need(v, s, p, 'unit', UNITS);
    opt(v, s, p, 'dpi', 'int');
    if (s.unit === 'mm' && (s.width > 1000 || s.height > 1000)) v.warn(p, 'a figure over 1 metre is unusual; check the unit');
  }
  function sAnalysis(v, a) {
    keys(v, a, '$', ['schema', 'schemaVersion', 'id', 'method', 'dataRef', 'view', 'inputs', 'options']);
    if (!need(v, a, '$', 'method', Object.keys(METHODS))) return;
    var m = METHODS[a.method];
    if (need(v, a, '$', 'dataRef', 'object')) {
      keys(v, a.dataRef, '$.dataRef', ['datasetId', 'fingerprint']);
      need(v, a.dataRef, '$.dataRef', 'datasetId', 'id');
      if ('fingerprint' in a.dataRef) fingerprintObj(v, a.dataRef.fingerprint, '$.dataRef.fingerprint'); else v.err('$.dataRef.fingerprint', 'required field "fingerprint" is missing');
    }
    if ('view' in a) sView(v, a.view, '$.view');
    if (need(v, a, '$', 'inputs', 'object')) {
      Object.keys(a.inputs).forEach(function (k) {
        if (!(k in m.inputs)) v.err('$.inputs.' + k, 'method "' + a.method + '" does not take "' + k + '"');
        else check(v, a.inputs[k], '$.inputs.' + k, 'string');
      });
      m.required.forEach(function (k) { if (!(k in a.inputs)) v.err('$.inputs.' + k, 'method "' + a.method + '" needs "' + k + '"'); });
    }
    if ('options' in a && check(v, a.options, '$.options', 'object')) {
      Object.keys(a.options).forEach(function (k) {
        if (!(k in m.options)) v.err('$.options.' + k, 'method "' + a.method + '" has no option "' + k + '"');
        else check(v, a.options[k], '$.options.' + k, m.options[k]);
      });
    }
  }
  function sResult(v, r) {
    keys(v, r, '$', ['schema', 'schemaVersion', 'id', 'analysisId', 'method', 'specHash', 'dataFingerprint', 'values', 'provenance', 'validation']);
    need(v, r, '$', 'analysisId', 'id'); need(v, r, '$', 'method', Object.keys(METHODS));
    need(v, r, '$', 'specHash', 'hash'); need(v, r, '$', 'dataFingerprint', 'hash');
    need(v, r, '$', 'values', 'object');
    if (need(v, r, '$', 'provenance', 'object')) {
      var p = r.provenance, P = '$.provenance';
      keys(v, p, P, ['createdAt', 'app', 'statsLibrary', 'algorithmVersion', 'method', 'rReference', 'options', 'rows', 'warnings']);
      need(v, p, P, 'createdAt', 'string'); need(v, p, P, 'app', 'string'); need(v, p, P, 'statsLibrary', 'string');
      need(v, p, P, 'algorithmVersion', 'string'); need(v, p, P, 'method', 'string'); need(v, p, P, 'rReference', 'string');
      need(v, p, P, 'options', 'object'); opt(v, p, P, 'warnings', 'strings');
      if (need(v, p, P, 'rows', 'object')) {
        var rw = p.rows;
        need(v, rw, P + '.rows', 'in', 'count'); need(v, rw, P + '.rows', 'used', 'count'); need(v, rw, P + '.rows', 'excluded', 'count');
        if (need(v, rw, P + '.rows', 'exclusions', 'array')) {
          var nEx = 0;
          rw.exclusions.forEach(function (e, i) {
            var q = P + '.rows.exclusions[' + i + ']';
            if (!check(v, e, q, 'object')) return;
            need(v, e, q, 'reason', 'string'); need(v, e, q, 'count', 'count'); need(v, e, q, 'rowKeys', 'array');
            if (Array.isArray(e.rowKeys) && e.rowKeys.length !== e.count) v.err(q + '.rowKeys', 'lists ' + e.rowKeys.length + ' rows but count is ' + e.count);
            nEx += e.count || 0;
          });
          if (nEx !== rw.excluded) v.err(P + '.rows.excluded', 'exclusion reasons add to ' + nEx + ', not ' + rw.excluded);
        }
        if (rw.in !== rw.used + rw.excluded) v.err(P + '.rows', 'rows in (' + rw.in + ') must equal rows used (' + rw.used + ') plus rows excluded (' + rw.excluded + ')');
      }
    }
    if (need(v, r, '$', 'validation', 'object')) need(v, r.validation, '$.validation', 'status', ['not yet validated against R', 'matches R fixture', 'differs from R fixture']);
  }
  function sComposition(v, c) {
    keys(v, c, '$', ['schema', 'schemaVersion', 'id', 'title', 'size', 'panels', 'tags']);
    opt(v, c, '$', 'title', 'text');
    if (need(v, c, '$', 'size', 'object')) sSize(v, c.size, '$.size');
    opt(v, c, '$', 'tags', ['A', 'a', '(a)', 'none']);
    if (need(v, c, '$', 'panels', 'array')) {
      if (!c.panels.length) v.err('$.panels', 'a composition needs at least one panel');
      c.panels.forEach(function (p, i) {
        var q = '$.panels[' + i + ']';
        if (!check(v, p, q, 'object')) return;
        keys(v, p, q, ['figureId', 'x', 'y', 'w', 'h', 'tag']);
        need(v, p, q, 'figureId', 'id'); opt(v, p, q, 'tag', 'text');
        ['x', 'y', 'w', 'h'].forEach(function (k) { need(v, p, q, k, 'number'); });
        if (p.w <= 0 || p.h <= 0) v.err(q, 'panel width and height must be above 0');
        if (p.x < 0 || p.y < 0 || p.x + p.w > 1 + 1e-9 || p.y + p.h > 1 + 1e-9) v.err(q, 'panel must sit inside the page (x, y, w, h are fractions from 0 to 1)');
      });
    }
  }

  /* ---------- meaning, against ctx ---------- */
  function datasetFor(v, ref, path) {
    var ds = v.ctx.datasets && v.ctx.datasets[ref.datasetId];
    if (!ds) { v.err(path + '.datasetId', 'no dataset "' + ref.datasetId + '" is loaded'); return null; }
    if (ref.fingerprint && ds.fingerprint && ref.fingerprint.value !== ds.fingerprint.value)
      v.err(path + '.fingerprint', 'the data in "' + ref.datasetId + '" changed since this was made; recompute before drawing');
    return ds;
  }
  function colCheck(v, ds, name, roles, path) {
    var c = ds.columns.filter(function (c) { return c.name === name; })[0];
    if (!c) { v.err(path, 'column "' + name + '" is not in dataset "' + ds.id + '"'); return null; }
    if (roles && roles.indexOf(c.role) < 0) v.err(path, 'column "' + name + '" is ' + c.role + ', but this needs ' + roles.join(' or '));
    return c;
  }
  function mView(v, ds, view, path) {
    if (!view || !Array.isArray(view.filters)) return;
    view.filters.forEach(function (f, i) { if (isObj(f) && typeof f.column === 'string') colCheck(v, ds, f.column, null, path + '.filters[' + i + '].column'); });
  }
  function resultFor(v, id, path, ds, method) {
    var r = v.ctx.results && v.ctx.results[id];
    if (!r) { v.err(path, 'no stored result "' + id + '"'); return null; }
    if (method && r.method !== method) v.err(path, 'result "' + id + '" is ' + r.method + ', but this needs ' + method);
    if (ds && ds.fingerprint && r.dataFingerprint !== ds.fingerprint.value) v.err(path, 'result "' + id + '" was computed on different data; it is stale');
    var a = v.ctx.analyses && v.ctx.analyses[r.analysisId];
    if (a && SGS.util && r.specHash !== SGS.util.hashObject(a)) v.err(path, 'result "' + id + '" no longer matches its analysis settings; it is stale');
    return r;
  }
  function mFigure(v, f) {
    var ds = datasetFor(v, f.dataRef, '$.dataRef');
    if (!ds) return;
    mView(v, ds, f.view, '$.view');
    f.layers.forEach(function (l, i) {
      var g = GEOMS[l.geom], p = '$.layers[' + i + ']';
      Object.keys(l.aes || {}).forEach(function (a) { if (typeof l.aes[a] === 'string') colCheck(v, ds, l.aes[a], g.roles[a], p + '.aes.' + a); });
      if (l.resultRef) resultFor(v, l.resultRef, p + '.resultRef', ds, g.method);
      else if (g.method) v.warn(p, 'layer "' + l.id + '" has no stored result yet; it will be computed before drawing');
    });
    if (f.facets) ['rows', 'cols'].forEach(function (k) { if (f.facets[k]) colCheck(v, ds, f.facets[k], ['categorical', 'binary'], '$.facets.' + k); });
    (f.annotations || []).forEach(function (a, i) { if (a.resultRef) resultFor(v, a.resultRef, '$.annotations[' + i + '].resultRef', ds, null); });
  }
  function mAnalysis(v, a) {
    var ds = datasetFor(v, a.dataRef, '$.dataRef');
    if (!ds) return;
    mView(v, ds, a.view, '$.view');
    var m = METHODS[a.method];
    Object.keys(a.inputs).forEach(function (k) { if (m.inputs[k] && typeof a.inputs[k] === 'string') colCheck(v, ds, a.inputs[k], m.inputs[k], '$.inputs.' + k); });
  }
  function mComposition(v, c) {
    c.panels.forEach(function (p, i) {
      if (typeof p.figureId === 'string' && !(v.ctx.figures && v.ctx.figures[p.figureId])) v.err('$.panels[' + i + '].figureId', 'no figure "' + p.figureId + '"');
    });
  }

  var STRUCT = { 'sgs.dataref': sDataref, 'sgs.figure': sFigure, 'sgs.analysis': sAnalysis, 'sgs.result': sResult, 'sgs.composition': sComposition };
  var MEANING = { 'sgs.figure': mFigure, 'sgs.analysis': mAnalysis, 'sgs.composition': mComposition };

  function validate(doc, ctx) {
    var v = new V(ctx);
    var kind = isObj(doc) ? doc.schema : null;
    if (KINDS.indexOf(kind) < 0) {
      if (isObj(doc)) v.err('$.schema', 'unknown spec kind ' + JSON.stringify(kind) + '; expected one of ' + KINDS.join(', '));
      else v.err('$', 'a spec must be a JSON object (got ' + type(doc) + ')');
      return { ok: false, errors: v.errors, warnings: v.warnings };
    }
    if (envelope(v, doc, kind)) {
      STRUCT[kind](v, doc);
      /* Only judge meaning once the structure is sound and there is something to check against. */
      if (!v.errors.length && ctx && MEANING[kind]) MEANING[kind](v, doc);
    }
    return { ok: v.errors.length === 0, errors: v.errors, warnings: v.warnings };
  }

  /* ---------- migrate ----------
     Each step upgrades one version to the next and records what it did. The only
     older version is the draft figure format from the first Phase 0 document:
       { schemaVersion: "0.1.0-draft", data: { datasetId, fingerprint, filters, missing }, ... }
     which becomes dataRef { datasetId, fingerprint } and view { filters, missing }. */
  var STEPS = {
    '0.1.0-draft': { to: '1.0.0', kinds: ['sgs.figure', 'sgs.analysis'], run: function (d, notes) {
      if (isObj(d.data)) {
        d.dataRef = { datasetId: d.data.datasetId };
        if (d.data.fingerprint !== undefined) d.dataRef.fingerprint = typeof d.data.fingerprint === 'string'
          ? { algo: 'sha256', canonical: 'sgs-table-v1', value: d.data.fingerprint } : d.data.fingerprint;
        var view = {};
        if (d.data.filters !== undefined) view.filters = d.data.filters;
        if (d.data.missing !== undefined) view.missing = d.data.missing === 'drop' ? 'complete-case' : d.data.missing;
        if (Object.keys(view).length) d.view = view;
        delete d.data;
        notes.push('moved "data" into "dataRef" and "view"');
      }
      if (d.schema === 'sgs.figure' && Array.isArray(d.layers)) d.layers.forEach(function (l) {
        if (isObj(l) && l.mapping && !l.aes) { l.aes = l.mapping; delete l.mapping; notes.push('renamed layer "mapping" to "aes" in layer ' + l.id); }
      });
    } }
  };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function migrate(doc) {
    if (!isObj(doc)) throw new Error('migrate needs a spec object');
    var d = clone(doc), notes = [], guard = 0;
    while (d.schemaVersion !== CURRENT) {
      var step = STEPS[d.schemaVersion];
      if (!step) throw new Error('cannot upgrade from version ' + JSON.stringify(d.schemaVersion) + '; known versions: ' + Object.keys(STEPS).concat(CURRENT).join(', '));
      if (step.kinds.indexOf(d.schema) < 0) throw new Error('version ' + d.schemaVersion + ' has no ' + d.schema + ' documents');
      step.run(d, notes);
      notes.push('upgraded ' + d.schemaVersion + ' to ' + step.to);
      d.schemaVersion = step.to;
      if (++guard > 20) throw new Error('migration loop');
    }
    return { doc: d, notes: notes, changed: notes.length > 0 };
  }

  SGS.spec = { CURRENT: CURRENT, KINDS: KINDS, GEOMS: GEOMS, METHODS: METHODS, validate: validate, migrate: migrate };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS.spec;
})(typeof globalThis !== 'undefined' ? globalThis : this);
