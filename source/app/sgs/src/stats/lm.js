/* Simple linear regression y ~ x with an intercept, matching stats::lm, summary.lm
   and predict.lm(interval = "confidence"). Centred sums are used for stability. */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  var D = SGS.dist || (typeof require !== 'undefined' ? require('./dist.js') : null);

  /* R's seq(from, to, length.out = n): from + (0:(n-1)) * by, with the last value set to `to`. */
  function seqLength(from, to, n) {
    if (n === 1) return [from];
    var by = (to - from) / (n - 1), out = [];
    for (var i = 0; i < n - 1; i++) out.push(from + i * by);
    out.push(to);
    return out;
  }

  function lmSimple(x, y, opts) {
    opts = opts || {};
    var level = opts.confLevel == null ? 0.95 : opts.confLevel;
    var gridN = opts.gridN == null ? 80 : opts.gridN;
    var n = x.length, i;
    if (n !== y.length) throw new Error('x and y differ in length');
    if (n < 3) return { n: n, error: 'at least 3 complete observations are needed (residual df would be ' + (n - 2) + ')' };
    var xbar = 0, ybar = 0;
    for (i = 0; i < n; i++) { xbar += x[i]; ybar += y[i]; }
    xbar /= n; ybar /= n;
    var sxx = 0, sxy = 0, syy = 0;
    for (i = 0; i < n; i++) { var dx = x[i] - xbar, dy = y[i] - ybar; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    if (!(sxx > 0)) return { n: n, error: 'x has no variation, so the slope cannot be estimated (R returns NA)' };
    var b1 = sxy / sxx, b0 = ybar - b1 * xbar;
    var rss = 0, mss = 0, fitted = new Array(n), resid = new Array(n);
    for (i = 0; i < n; i++) {
      fitted[i] = b0 + b1 * x[i]; resid[i] = y[i] - fitted[i];
      rss += resid[i] * resid[i]; mss += (fitted[i] - ybar) * (fitted[i] - ybar);
    }
    var df = n - 2, sigma2 = rss / df, sigma = Math.sqrt(sigma2);
    var seB1 = Math.sqrt(sigma2 / sxx), seB0 = Math.sqrt(sigma2 * (1 / n + xbar * xbar / sxx));
    var tB0 = b0 / seB0, tB1 = b1 / seB1;
    var r2 = mss / (mss + rss), adjR2 = 1 - (1 - r2) * (n - 1) / df;
    var F = (mss / 1) / sigma2;
    var tcrit = D.qt(1 - (1 - level) / 2, df);
    var lo = Math.min.apply(null, x), hi = Math.max.apply(null, x);
    var grid = seqLength(lo, hi, gridN).map(function (x0) {
      var fit = b0 + b1 * x0, se = Math.sqrt(sigma2 * (1 / n + (x0 - xbar) * (x0 - xbar) / sxx));
      return { x: x0, fit: fit, se: se, lwr: fit - tcrit * se, upr: fit + tcrit * se };
    });
    return {
      n: n, df: df,
      coefficients: [
        { term: '(Intercept)', estimate: b0, se: seB0, t: tB0, p: D.ptTwoSided(tB0, df),
          ci: [b0 - tcrit * seB0, b0 + tcrit * seB0] },
        { term: 'x', estimate: b1, se: seB1, t: tB1, p: D.ptTwoSided(tB1, df),
          ci: [b1 - tcrit * seB1, b1 + tcrit * seB1] }],
      sigma: sigma, rSquared: r2, adjRSquared: adjR2,
      fstatistic: { value: F, numdf: 1, dendf: df, p: D.ptTwoSided(tB1, df) },
      confLevel: level, tcrit: tcrit, band: grid,
      xRange: [lo, hi]
    };
  }

  SGS.lm = { lmSimple: lmSimple, seqLength: seqLength };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS.lm;
})(typeof globalThis !== 'undefined' ? globalThis : this);
