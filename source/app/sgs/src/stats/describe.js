/* Quantiles (R type 7) and box plot statistics as ggplot2's stat_boxplot computes them. */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};

  function sortedNumeric(xs) { return xs.slice().sort(function (a, b) { return a - b; }); }

  /* R quantile(x, p, type = 7) on an already sorted array, in the same arithmetic as
     R's quantile.default: index = 1 + (n - 1) p; result (1 - h) x[lo] + h x[hi]. */
  function quantile7Sorted(s, p) {
    var n = s.length;
    if (n === 0) return NaN;
    var index = (n - 1) * p, lo = Math.floor(index), hi = Math.ceil(index);
    var q = s[lo];
    if (index > lo && s[hi] !== q) { var h = index - lo; q = (1 - h) * q + h * s[hi]; }
    return q;
  }
  function quantile7(xs, p) { return quantile7Sorted(sortedNumeric(xs), p); }

  /* Box statistics for one group, matching ggplot2 stat_boxplot (no weights):
     quantiles type 7; outliers beyond coef * IQR from the hinges; whiskers move
     to the range of the hinges and non-outlying values when outliers exist. */
  function boxStats(ys, coef) {
    if (coef === undefined) coef = 1.5;
    var s = sortedNumeric(ys), n = s.length;
    if (n === 0) return { n: 0, error: 'no non-missing values' };
    var q = [0, 0.25, 0.5, 0.75, 1].map(function (p) { return quantile7Sorted(s, p); });
    var iqr = q[3] - q[1];
    var lowFence = q[1] - coef * iqr, highFence = q[3] + coef * iqr;
    var outliers = s.filter(function (v) { return v < lowFence || v > highFence; });
    var ymin = q[0], ymax = q[4];
    if (outliers.length) {
      var keep = [q[1], q[2], q[3]].concat(s.filter(function (v) { return !(v < lowFence || v > highFence); }));
      ymin = Math.min.apply(null, keep); ymax = Math.max.apply(null, keep);
    }
    return {
      n: n, ymin: ymin, lower: q[1], middle: q[2], upper: q[3], ymax: ymax,
      outliers: outliers, notchlower: q[2] - 1.58 * iqr / Math.sqrt(n), notchupper: q[2] + 1.58 * iqr / Math.sqrt(n),
      relvarwidth: Math.sqrt(n), coef: coef
    };
  }

  SGS.describe = { quantile7: quantile7, quantile7Sorted: quantile7Sorted, boxStats: boxStats };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS.describe;
})(typeof globalThis !== 'undefined' ? globalThis : this);
