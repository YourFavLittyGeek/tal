/* Kaplan-Meier estimate matching survival::survfit(Surv(time, event) ~ strata):
   all distinct times (events and censorings), Greenwood standard error of
   -log(S) (survfit's std.err), confidence limits for conf.type "log",
   "log-log" and "plain", and number at risk at chosen times. */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  var D = SGS.dist || (typeof require !== 'undefined' ? require('./dist.js') : null);

  function kmOne(time, event, opts) {
    var level = opts.confLevel == null ? 0.95 : opts.confLevel;
    var confType = opts.confType || 'log';
    var z = D.qnorm(1 - (1 - level) / 2);
    var n = time.length;
    var idx = time.map(function (t, i) { return i; }).sort(function (a, b) { return time[a] - time[b]; });
    var rows = [], s = 1, gw = 0, i = 0, atRisk = n;
    while (i < n) {
      var t = time[idx[i]], d = 0, c = 0;
      while (i < n && time[idx[i]] === t) { if (event[idx[i]]) d++; else c++; i++; }
      if (d > 0) {
        s = s * (1 - d / atRisk);
        gw += atRisk === d ? Infinity : d / (atRisk * (atRisk - d));
      }
      var se = Math.sqrt(gw);
      var ci = confLimits(s, se, z, confType);
      rows.push({ time: t, nRisk: atRisk, nEvent: d, nCensor: c, surv: s, stdErr: se, lower: ci[0], upper: ci[1] });
      atRisk -= d + c;
    }
    return { n: n, nEvents: rows.reduce(function (a, r) { return a + r.nEvent; }, 0), rows: rows,
      confType: confType, confLevel: level };
  }

  /* survfit's confidence limits; null stands for R's NA. */
  function confLimits(p, se, z, type) {
    if (type === 'plain') {
      if (!isFinite(se)) return [null, null];
      var se2 = z * se * p;
      return [Math.max(p - se2, 0), Math.min(p + se2, 1)];
    }
    if (type === 'log') {
      if (p === 0 || !isFinite(se)) return [null, null];
      return [Math.exp(Math.log(p) - z * se), Math.min(Math.exp(Math.log(p) + z * se), 1)];
    }
    if (type === 'log-log') {
      if (p === 0 || p === 1 || !isFinite(se)) return [null, null];
      var ll = Math.log(-Math.log(p)), s2 = z * se / Math.log(p);
      var a = Math.exp(-Math.exp(ll + s2)), b = Math.exp(-Math.exp(ll - s2));
      return [Math.min(a, b), Math.max(a, b)];
    }
    throw new Error('unknown conf.type ' + type);
  }

  /* Number at risk at time t: subjects whose time is at or after t. */
  function nRiskAt(time, t) { var k = 0; for (var i = 0; i < time.length; i++) if (time[i] >= t) k++; return k; }

  function kaplanMeier(time, event, group, opts) {
    opts = opts || {};
    var levels = opts.levels;
    if (!group) {
      var one = kmOne(time, event, opts);
      one.stratum = null;
      if (opts.riskTimes) one.atRisk = opts.riskTimes.map(function (t) { return { time: t, nRisk: nRiskAt(time, t) }; });
      return { strata: [one], confType: one.confType, confLevel: one.confLevel };
    }
    if (!levels) levels = Array.from(new Set(group)).sort();
    var strata = levels.map(function (lv) {
      var ti = [], ev = [];
      for (var i = 0; i < time.length; i++) if (group[i] === lv) { ti.push(time[i]); ev.push(event[i]); }
      var r = ti.length ? kmOne(ti, ev, opts) : { n: 0, nEvents: 0, rows: [] };
      r.stratum = lv;
      if (opts.riskTimes) r.atRisk = opts.riskTimes.map(function (t) { return { time: t, nRisk: nRiskAt(ti, t) }; });
      return r;
    });
    return { strata: strata, confType: opts.confType || 'log', confLevel: opts.confLevel == null ? 0.95 : opts.confLevel };
  }

  SGS.km = { kaplanMeier: kaplanMeier, confLimits: confLimits, nRiskAt: nRiskAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS.km;
})(typeof globalThis !== 'undefined' ? globalThis : this);
