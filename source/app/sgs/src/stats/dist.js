/* Distribution functions used by SGS statistics.
   Algorithms: Lanczos log-gamma (g = 7, 9 terms); regularized incomplete beta by
   Lentz's continued fraction; regularized incomplete gamma by series and continued
   fraction; normal quantile by Acklam's rational start refined with Halley steps
   against the accurate normal CDF; t quantile by safeguarded Newton on pt.
   Every function here is checked against closed forms and, once fixtures exist,
   against R (see golden/). */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  var LN_SQRT_2PI = 0.9189385332046727;
  var EPS = 1e-16, TINY = 1e-300;

  var LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LANCZOS[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return LN_SQRT_2PI + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function lbeta(a, b) { return lgamma(a) + lgamma(b) - lgamma(a + b); }

  function betacf(x, a, b) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, m, m2, aa, del, h;
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d; h = d;
    for (m = 1; m <= 100000; m++) {
      m2 = 2 * m;
      aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
      c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; del = d * c; h *= del;
      if (Math.abs(del - 1) < EPS) return h;
    }
    throw new Error('ibeta: continued fraction did not converge');
  }
  /* Regularized incomplete beta I_x(a, b); with upper = true returns 1 - I_x(a, b)
     computed directly, so small upper tails keep full precision. */
  function ibeta(x, a, b, upper) {
    if (x <= 0) return upper ? 1 : 0;
    if (x >= 1) return upper ? 0 : 1;
    var lfront = a * Math.log(x) + b * Math.log1p(-x) - lbeta(a, b);
    if (x < (a + 1) / (a + b + 2)) {
      var lo = Math.exp(lfront) * betacf(x, a, b) / a;
      return upper ? 1 - lo : lo;
    }
    var hi = Math.exp(lfront) * betacf(1 - x, b, a) / b;
    return upper ? hi : 1 - hi;
  }

  /* Regularized lower incomplete gamma P(a, x) and upper Q(a, x). */
  function gammaP(a, x) { return x <= 0 ? 0 : (x < a + 1 ? gser(a, x) : 1 - gcf(a, x)); }
  function gammaQ(a, x) { return x <= 0 ? 1 : (x < a + 1 ? 1 - gser(a, x) : gcf(a, x)); }
  function gser(a, x) {
    var ap = a, sum = 1 / a, del = sum;
    for (var n = 0; n < 100000; n++) {
      ap += 1; del *= x / ap; sum += del;
      if (Math.abs(del) < Math.abs(sum) * EPS) return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
    }
    throw new Error('gammaP: series did not converge');
  }
  function gcf(a, x) {
    var b = x + 1 - a, c = 1 / TINY, d = 1 / b, h = d, an, del;
    for (var i = 1; i < 100000; i++) {
      an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < TINY) d = TINY;
      c = b + an / c; if (Math.abs(c) < TINY) c = TINY;
      d = 1 / d; del = d * c; h *= del;
      if (Math.abs(del - 1) < EPS) return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
    }
    throw new Error('gammaQ: continued fraction did not converge');
  }

  /* Standard normal CDF. lowerTail false gives the upper tail directly. */
  function pnorm(x, lowerTail) {
    if (lowerTail === undefined) lowerTail = true;
    if (isNaN(x)) return NaN;
    if (x === Infinity) return lowerTail ? 1 : 0;
    if (x === -Infinity) return lowerTail ? 0 : 1;
    var h = x * x / 2, tail = 0.5 * gammaQ(0.5, h); // P(Z > |x|)
    if (x >= 0) return lowerTail ? 1 - tail : tail;
    return lowerTail ? tail : 1 - tail;
  }
  function dnorm(x) { return Math.exp(-0.5 * x * x - LN_SQRT_2PI); }

  var QA = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
  var QB = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
  var QC = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
  var QD = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
  function qnorm(p) {
    if (isNaN(p) || p < 0 || p > 1) return NaN;
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    var q, r, x, plow = 0.02425;
    if (p < plow) {
      q = Math.sqrt(-2 * Math.log(p));
      x = (((((QC[0] * q + QC[1]) * q + QC[2]) * q + QC[3]) * q + QC[4]) * q + QC[5]) / ((((QD[0] * q + QD[1]) * q + QD[2]) * q + QD[3]) * q + 1);
    } else if (p <= 1 - plow) {
      q = p - 0.5; r = q * q;
      x = (((((QA[0] * r + QA[1]) * r + QA[2]) * r + QA[3]) * r + QA[4]) * r + QA[5]) * q / (((((QB[0] * r + QB[1]) * r + QB[2]) * r + QB[3]) * r + QB[4]) * r + 1);
    } else {
      q = Math.sqrt(-2 * Math.log1p(-p));
      x = -(((((QC[0] * q + QC[1]) * q + QC[2]) * q + QC[3]) * q + QC[4]) * q + QC[5]) / ((((QD[0] * q + QD[1]) * q + QD[2]) * q + QD[3]) * q + 1);
    }
    // Halley refinement against the accurate CDF, using the smaller tail for precision.
    for (var it = 0; it < 3; it++) {
      var e = x < 0 ? pnorm(x, true) - p : (1 - p) - pnorm(x, false);
      var u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
      x = x - u / (1 + x * u / 2);
    }
    return x;
  }

  /* Student t. pt(t, df, lowerTail). */
  function pt(t, df, lowerTail) {
    if (lowerTail === undefined) lowerTail = true;
    if (isNaN(t) || !(df > 0)) return NaN;
    if (t === Infinity) return lowerTail ? 1 : 0;
    if (t === -Infinity) return lowerTail ? 0 : 1;
    if (df === Infinity) return pnorm(t, lowerTail);
    var x = df / (df + t * t);
    var tail = 0.5 * ibeta(x, df / 2, 0.5); // P(T > |t|)
    if (t >= 0) return lowerTail ? 1 - tail : tail;
    return lowerTail ? tail : 1 - tail;
  }
  /* Two-sided p-value P(|T| >= |t|), computed without cancellation. */
  function ptTwoSided(t, df) {
    if (isNaN(t) || !(df > 0)) return NaN;
    if (!isFinite(t)) return 0;
    return ibeta(df / (df + t * t), df / 2, 0.5);
  }
  function dt(t, df) {
    return Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI) - (df + 1) / 2 * Math.log1p(t * t / df));
  }
  function qt(p, df) {
    if (isNaN(p) || p < 0 || p > 1 || !(df > 0)) return NaN;
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    if (p === 0.5) return 0;
    if (df === Infinity) return qnorm(p);
    if (p < 0.5) return -qt(1 - p, df);
    // Solve pt(t) = p for t > 0. Work on the upper tail q = 1 - p for precision.
    var q = 1 - p;
    var lo = 0, hi = 1, x = qnorm(p);
    while (pt(hi, df, false) > q) { lo = hi; hi *= 2; if (hi > 1e300) return Infinity; }
    if (!(x > lo && x < hi)) x = (lo + hi) / 2;
    for (var i = 0; i < 200; i++) {
      var f = pt(x, df, false) - q; // decreasing in x
      if (f > 0) lo = x; else hi = x;
      var step = f / dt(x, df);     // Newton on upper tail: d/dx upper = -dt
      var nx = x + step;
      if (!(nx > lo && nx < hi)) nx = (lo + hi) / 2;
      if (Math.abs(nx - x) <= 1e-15 * Math.max(1, Math.abs(nx))) return nx;
      x = nx;
    }
    return x;
  }

  SGS.dist = { lgamma: lgamma, lbeta: lbeta, ibeta: ibeta, gammaP: gammaP, gammaQ: gammaQ,
    pnorm: pnorm, dnorm: dnorm, qnorm: qnorm, pt: pt, ptTwoSided: ptTwoSided, dt: dt, qt: qt };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS.dist;
})(typeof globalThis !== 'undefined' ? globalThis : this);
