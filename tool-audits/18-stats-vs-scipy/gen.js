// Runs TAL's statistics on fixed made-up samples and prints JSON for a scipy comparison.
const St = require('/tmp/a6/app/stats.js');
let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const a = Array.from({ length: 23 }, () => +(50 + 10 * norm()).toFixed(1)), b = Array.from({ length: 31 }, () => +(56 + 14 * norm()).toFixed(1)), c = Array.from({ length: 18 }, () => +(53 + 9 * norm()).toFixed(1));
const ia = Array.from({ length: 25 }, () => Math.floor(rnd() * 7)), ib = Array.from({ length: 25 }, () => Math.floor(rnd() * 7));
const pre = Array.from({ length: 20 }, () => +(100 + 15 * norm()).toFixed(0)), post = pre.map((v) => v + Math.round(5 + 8 * norm()));
const tab = [[12, 5, 9], [7, 14, 6]], t2 = [[3, 9], [8, 2]], t22 = [[20, 15], [12, 25]];
const out = { data: { a, b, c, ia, ib, pre, post, tab, t2, t22 }, r: {
  welch: St.ttest(a, b), student: St.ttest(a, b, true), paired: St.pairedT(post, pre), mw: St.mannWhitney(ia, ib), mwc: St.mannWhitney(a, b), wil: St.wilcoxon(post, pre),
  chisq: St.chisq(tab), chisq22: St.chisq(t22), fisher: St.fisher2(3, 9, 8, 2), anova: St.anova([a, b, c]), kw: St.kruskal([a, b, c]), pearson: St.pearson(a.slice(0, 20), pre), spearman: St.spearman(ia, ib) } };
console.log(JSON.stringify(out));
