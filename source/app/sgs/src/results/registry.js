/* Method registry: each computation the studio can run, with its R reference and
   algorithm version. A method receives clean numeric/level vectors (rows already
   filtered and complete) and returns plain values. Exclusion is done by the store. */
(function (G) {
  'use strict';
  var SGS = G.SGS = G.SGS || {};
  var req = typeof require !== 'undefined' ? require : null;
  var Dsc = SGS.describe || req('../stats/describe.js');
  var Lm = SGS.lm || req('../stats/lm.js');
  var Km = SGS.km || req('../stats/km.js');

  function groupsOf(g, levels) {
    if (!g) return [null];
    var present = {};
    g.forEach(function (v) { present[v] = 1; });
    return (levels || Object.keys(present).sort()).filter(function (l) { return present[l]; });
  }
  function pick(arr, g, lv) { return lv === null ? arr : arr.filter(function (v, i) { return g[i] === lv; }); }

  var METHODS = {
    box_stats: {
      label: 'Box plot statistics',
      algorithmVersion: 'box_stats/1',
      rReference: 'ggplot2::stat_boxplot via layer_data(); quantile(type = 7); coef = 1.5',
      /* Which inputs are numbers and which are groups. */
      numeric: ['y'], levels: ['group'],
      run: function (v, opts, meta) {
        var coef = opts.coef == null ? 1.5 : opts.coef;
        return { coef: coef, groups: groupsOf(v.group, meta.levels.group).map(function (lv) {
          var s = Dsc.boxStats(pick(v.y, v.group, lv), coef); s.group = lv; return s;
        }) };
      }
    },
    lm_simple: {
      label: 'Linear regression with confidence band',
      algorithmVersion: 'lm_simple/1',
      rReference: 'stats::lm(y ~ x); summary.lm; predict.lm(interval = "confidence") on seq(min(x), max(x), length.out = 80)',
      numeric: ['x', 'y'], levels: ['group'],
      run: function (v, opts, meta) {
        return { fits: groupsOf(v.group, meta.levels.group).map(function (lv) {
          var f = Lm.lmSimple(pick(v.x, v.group, lv), pick(v.y, v.group, lv), { confLevel: opts.level, gridN: opts.gridN });
          f.group = lv; return f;
        }) };
      }
    },
    km: {
      label: 'Kaplan–Meier survival with confidence band and number at risk',
      algorithmVersion: 'km/1',
      rReference: 'survival::survfit(Surv(time, event) ~ strata, conf.type = "log"); summary(fit, times = riskTimes)$n.risk',
      numeric: ['time', 'event'], levels: ['strata'],
      check: function (row) {
        if (row.time < 0) return 'time below 0';
        if (row.event !== 0 && row.event !== 1) return 'event not coded 0 or 1';
        return null;
      },
      run: function (v, opts, meta) {
        return Km.kaplanMeier(v.time, v.event, v.strata || null,
          { confType: opts.confType, confLevel: opts.level, riskTimes: opts.riskTimes, levels: v.strata ? groupsOf(v.strata, meta.levels.strata) : undefined });
      }
    }
  };

  SGS.registry = { METHODS: METHODS };
  if (typeof module !== 'undefined' && module.exports) module.exports = SGS.registry;
})(typeof globalThis !== 'undefined' ? globalThis : this);
