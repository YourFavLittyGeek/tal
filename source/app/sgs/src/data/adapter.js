/* Data adapter: reads a Research Toolkit table { cols: [names], rows: [[values]] }
   and describes it for plotting. It never cleans, merges, reshapes or imports data;
   those stay in the toolkit. It changes nothing in the table it is given. */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  var U = SGS.util || (typeof require !== 'undefined' ? require('../util/sha256.js') : null);

  var MISSING_STRINGS = { '': 1, 'NA': 1, 'NaN': 1, 'N/A': 1, 'NULL': 1, 'null': 1 };
  var NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  /* A host such as TAL can lend its own reader, so a table is read the same way in both:
     { isMissing(v), toNumber(v), isId(name), isDateColumn(values), hasTime(v) }. Without one, the
     engine's own rules below apply. The fingerprint always uses the engine's own rules, so it
     does not depend on the host. */
  var host = null;
  function useReader(r) { host = r || null; }
  function isMissing(v) { return host ? !!host.isMissing(v) : ownMissing(v); }
  function toNumber(v) { return host ? (isMissing(v) ? null : host.toNumber(v)) : ownNumber(v); }

  function ownMissing(v) {
    if (v === null || v === undefined) return true;
    if (typeof v === 'number') return isNaN(v);
    if (typeof v === 'string') return MISSING_STRINGS.hasOwnProperty(v.trim());
    return false;
  }
  /* Number or null. Accepts numbers and plain numeric text (no thousands separators). */
  function ownNumber(v) {
    if (ownMissing(v)) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    var s = String(v).trim();
    return NUM_RE.test(s) ? Number(s) : null;
  }

  function checkTable(table) {
    if (!table || !Array.isArray(table.cols) || !Array.isArray(table.rows)) throw new Error('A table needs cols and rows arrays');
    var seen = {};
    table.cols.forEach(function (c) {
      if (typeof c !== 'string') throw new Error('Column names must be text');
      if (seen[c]) throw new Error('Duplicate column name: ' + c);
      seen[c] = 1;
    });
    /* A row may be shorter than cols: toolkit tables drop blank trailing cells, and
       those cells read as missing everywhere (column(), fingerprint, exclusions), so a
       short row and the same row padded with blanks give the same fingerprint. A row
       longer than cols is a data error. */
    table.rows.forEach(function (r, i) {
      if (!Array.isArray(r)) throw new Error('Row ' + (i + 1) + ' is not a list of values');
      if (r.length > table.cols.length) throw new Error('Row ' + (i + 1) + ' has ' + r.length + ' values, expected at most ' + table.cols.length);
    });
  }

  function column(table, name) {
    var j = table.cols.indexOf(name);
    if (j < 0) throw new Error('No column named ' + name);
    return table.rows.map(function (r) { return r[j]; });
  }

  /* Plotting role of a column: continuous, binary, date, categorical or id. */
  function detectRole(name, values) {
    var present = values.filter(function (v) { return !isMissing(v); });
    if (!present.length) return { role: 'empty' };
    if (host && host.isId(name)) return { role: 'id', repeats: new Set(present.map(function (v) { return String(v).trim(); })).size < present.length };
    if (host && host.isDateColumn(present)) return { role: 'date', hasTime: present.some(host.hasTime) };
    var nums = present.map(toNumber);
    var allNum = nums.every(function (x) { return x !== null; });
    var distinct = Array.from(new Set(present.map(function (v) { return allNum ? toNumber(v) : String(v); })));
    if (/(^|_)(id|mrn|study_?id|subject)$/i.test(name) && distinct.length === present.length) return { role: 'id' };
    /* Mostly numbers with a few text entries (such as "not done"): treat as a number
       column and count the text entries, which are left out of computations with a
       stated reason. Nothing is silently converted. */
    var nNum = nums.filter(function (x) { return x !== null; }).length;
    if (!allNum && nNum >= 0.9 * present.length && nNum >= 3) return { role: 'continuous', nNonNumeric: present.length - nNum };
    /* With a host reader, a mostly numeric column with up to 5 kinds of text ("90+") also stays a number column. */
    if (host && !allNum && new Set(nums.filter(function (n) { return n !== null; })).size > 2 && nNum >= 0.5 * present.length && new Set(present.filter(function (v, i) { return nums[i] === null; }).map(function (v) { return String(v).trim(); })).size <= 5) return { role: 'continuous', nNonNumeric: present.length - nNum };
    if (allNum) {
      if (distinct.length <= 2 && distinct.every(function (x) { return x === 0 || x === 1; })) return { role: 'binary', coding: { event: 1, other: 0 } };
      return { role: 'continuous' };
    }
    if (present.every(function (v) { return typeof v === 'string' && DATE_RE.test(v.trim()); })) return { role: 'date' };
    var levels = distinct.map(String).sort(); // code-point order, like R in the C locale
    return { role: 'categorical', levels: levels };
  }

  /* Canonical text of a table for fingerprinting ('sgs-table-v1'): columns sorted
     by name, each row as a JSON array in that column order, rows sorted, joined by
     newlines. Missing values become null; numeric text that round-trips exactly
     (so not '01') becomes a number. Row order and column order do not matter. */
  function canonicalValue(v) {
    if (ownMissing(v)) return null;
    if (typeof v === 'number') return Object.is(v, -0) ? 0 : v;
    if (typeof v === 'string') {
      var s = v.trim();
      if (NUM_RE.test(s) && String(Number(s)) === s) return Number(s);
      return s;
    }
    return v;
  }
  function canonicalTable(table) {
    checkTable(table);
    var order = table.cols.map(function (c, j) { return [c, j]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    var lines = table.rows.map(function (r) { return JSON.stringify(order.map(function (o) { return canonicalValue(r[o[1]]); })); });
    lines.sort();
    return JSON.stringify(order.map(function (o) { return o[0]; })) + '\n' + lines.join('\n');
  }
  function fingerprint(table) {
    return { algo: 'sha256', canonical: 'sgs-table-v1', value: U.sha256(canonicalTable(table)) };
  }

  /* Build an sgs.dataref describing a toolkit table. */
  function describeTable(table, origin, opts) {
    opts = opts || {};
    checkTable(table);
    var fp = fingerprint(table);
    var columns = table.cols.map(function (name) {
      var vals = column(table, name);
      var det = detectRole(name, vals);
      var override = opts.roles && opts.roles[name];
      var col = { name: name, role: override || det.role, nMissing: vals.filter(isMissing).length };
      if (override) col.detectedRole = det.role;
      if (det.levels && (col.role === 'categorical')) col.levels = det.levels;
      if (col.role === 'categorical' && !det.levels) col.levels = Array.from(new Set(vals.filter(function (v) { return !isMissing(v); }).map(String))).sort();
      if (det.coding && col.role === 'binary') col.coding = det.coding;
      if (det.repeats) col.repeats = true;
      if (det.hasTime) col.hasTime = true;
      if (det.nNonNumeric) col.nNonNumeric = det.nNonNumeric;
      return col;
    });
    return {
      schema: 'sgs.dataref', schemaVersion: '1.0.0',
      id: opts.id || 'ds_' + fp.value.slice(0, 8),
      origin: origin || { kind: 'toolkit-table', name: null, step: null },
      fingerprint: fp,
      nRows: table.rows.length,
      rowKey: opts.rowKey || 'row_index',
      columns: columns
    };
  }

  /* Row keys used in provenance: 1-based row numbers, or a key column's values. */
  function rowKeys(table, rowKey) {
    if (!rowKey || rowKey === 'row_index') return table.rows.map(function (r, i) { return i + 1; });
    return column(table, rowKey);
  }

  SGS.data = { useReader: useReader, isMissing: isMissing, toNumber: toNumber, column: column, detectRole: detectRole,
    canonicalTable: canonicalTable, fingerprint: fingerprint, describeTable: describeTable,
    rowKeys: rowKeys, checkTable: checkTable };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS.data;
})(typeof globalThis !== 'undefined' ? globalThis : this);
