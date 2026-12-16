/* Small statistics library for the research toolkit. Pure functions, no libraries. Works in the browser and in Node. */
(function (root) {
  const S = {};
  const LN_SQRT_2PI = 0.9189385332046728;
  function lgamma(x) {
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; let a = c[0]; const t = x + g + 0.5;
    for (let i = 1; i < 9; i++) a += c[i] / (x + i);
    return LN_SQRT_2PI + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function betacf(a, b, x) {
    const MAXIT = 300, EPS = 3e-14, FPMIN = 1e-300;
    let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - (qab * x) / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m;
      let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; h *= d * c;
      aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }
  // regularized incomplete beta I_x(a,b)
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
  }
  // regularized lower incomplete gamma P(a,x)
  function gammp(a, x) {
    if (x <= 0) return 0;
    if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 1000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; } return sum * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
    let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (let i = 1; i < 1000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break; }
    return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
  }
  const pnorm = (z) => (z < 0 ? 0.5 * (1 - gammp(0.5, (z * z) / 2)) : 0.5 * (1 + gammp(0.5, (z * z) / 2)));
  function qnorm(p) {
    if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pl = 0.02425; let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q;
    return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const pt2 = (t, df) => ibeta(df / (df + t * t), df / 2, 0.5); // two-sided p
  function qt(p, df) { // quantile, p in (0,1)
    if (df > 1e6) return qnorm(p);
    const target = 2 * Math.min(p, 1 - p); let lo = 0, hi = 1e4;
    for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (pt2(mid, df) > target) lo = mid; else hi = mid; }
    const t = (lo + hi) / 2; return p < 0.5 ? -t : t;
  }
  const pchisqU = (x, k) => (x <= 0 ? 1 : 1 - gammp(k / 2, x / 2));
  const pfU = (f, d1, d2) => (f <= 0 ? 1 : ibeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2));

  const nums = (a) => a.filter((x) => typeof x === 'number' && isFinite(x));
  const sum = (a) => a.reduce((t, x) => t + x, 0);
  const mean = (a) => (a.length ? sum(a) / a.length : NaN);
  const variance = (a) => { if (a.length < 2) return NaN; const m = mean(a); return sum(a.map((x) => (x - m) ** 2)) / (a.length - 1); };
  const sd = (a) => Math.sqrt(variance(a));
  const quantile = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const pos = (s.length - 1) * q; const lo = Math.floor(pos), hi = Math.ceil(pos); return s[lo] + (s[hi] - s[lo]) * (pos - lo); };
  const median = (a) => quantile(a, 0.5);
  function ranks(a) {
    const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]); const r = new Array(a.length); const ties = [];
    for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const rk = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = rk; if (j > i) ties.push(j - i + 1); i = j + 1; }
    r.ties = ties; return r;
  }
  function skew(a) { const n = a.length; if (n < 3) return NaN; const m = mean(a), s = sd(a); return (n / ((n - 1) * (n - 2))) * sum(a.map((x) => ((x - m) / s) ** 3)); }

  function ttest(x, y, pooled) {
    const n1 = x.length, n2 = y.length, m1 = mean(x), m2 = mean(y), v1 = variance(x), v2 = variance(y);
    let se, df;
    if (pooled) { const sp = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2); se = Math.sqrt(sp * (1 / n1 + 1 / n2)); df = n1 + n2 - 2; }
    else { se = Math.sqrt(v1 / n1 + v2 / n2); df = (v1 / n1 + v2 / n2) ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1)); }
    const t = (m1 - m2) / se, q = qt(0.975, df);
    return { stat: t, df, p: pt2(t, df), diff: m1 - m2, lo: m1 - m2 - q * se, hi: m1 - m2 + q * se, name: pooled ? "Student's t-test" : "Welch's t-test", statName: 't' };
  }
  function pairedT(x, y) { const d = x.map((v, i) => v - y[i]); const n = d.length, m = mean(d), se = sd(d) / Math.sqrt(n), t = m / se, q = qt(0.975, n - 1); return { stat: t, df: n - 1, p: pt2(t, n - 1), diff: m, lo: m - q * se, hi: m + q * se, name: 'Paired t-test', statName: 't' }; }
  function mannWhitney(x, y) {
    const all = [...x, ...y], r = ranks(all), n1 = x.length, n2 = y.length, N = n1 + n2;
    const R1 = sum(r.slice(0, n1)), U1 = R1 - (n1 * (n1 + 1)) / 2, U = Math.min(U1, n1 * n2 - U1);
    const tc = sum(r.ties.map((t) => t ** 3 - t)); const sdU = Math.sqrt(((n1 * n2) / 12) * (N + 1 - tc / (N * (N - 1))));
    const z = (Math.abs(U1 - (n1 * n2) / 2) - 0.5) / sdU;
    return { stat: U1, z, p: Math.min(1, 2 * (1 - pnorm(Math.abs(z)))), name: 'Mann-Whitney U test', statName: 'U' };
  }
  function wilcoxon(x, y) {
    const d = x.map((v, i) => v - y[i]).filter((v) => v !== 0); const n = d.length; const r = ranks(d.map(Math.abs));
    const W = sum(r.filter((_, i) => d[i] > 0)); const tc = sum(r.ties.map((t) => t ** 3 - t));
    const sdW = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - tc / 48); const z = (Math.abs(W - (n * (n + 1)) / 4) - 0.5) / sdW;
    return { stat: W, z, p: Math.min(1, 2 * (1 - pnorm(Math.abs(z)))), name: 'Wilcoxon signed-rank test', statName: 'W' };
  }
  function chisq(tab) { // tab: rows x cols counts
    const R = tab.length, C = tab[0].length, rs = tab.map(sum), cs = tab[0].map((_, j) => sum(tab.map((r) => r[j]))), N = sum(rs);
    let x2 = 0, minE = Infinity, small = 0;
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const e = (rs[i] * cs[j]) / N; minE = Math.min(minE, e); if (e < 5) small++; if (e > 0) x2 += (tab[i][j] - e) ** 2 / e; }
    const df = (R - 1) * (C - 1);
    return { stat: x2, df, p: pchisqU(x2, df), minE, smallShare: small / (R * C), name: "Pearson's chi-square test", statName: 'χ²' };
  }
  function fisher2(a, b, c, d) {
    const n = a + b + c + d, r1 = a + b, c1 = a + c;
    const lf = (k) => lgamma(k + 1);
    const pr = (x) => Math.exp(lf(r1) + lf(n - r1) + lf(c1) + lf(n - c1) - lf(n) - lf(x) - lf(r1 - x) - lf(c1 - x) - lf(n - r1 - c1 + x));
    const p0 = pr(a); let p = 0;
    for (let x = Math.max(0, r1 + c1 - n); x <= Math.min(r1, c1); x++) { const q = pr(x); if (q <= p0 * (1 + 1e-7)) p += q; }
    return { p: Math.min(1, p), name: "Fisher's exact test", statName: '' };
  }
  function anova(groups) {
    const all = groups.flat(), gm = mean(all), k = groups.length, N = all.length;
    const ssb = sum(groups.map((g) => g.length * (mean(g) - gm) ** 2)), ssw = sum(groups.map((g) => sum(g.map((x) => (x - mean(g)) ** 2))));
    const f = ssb / (k - 1) / (ssw / (N - k));
    return { stat: f, df: `${k - 1}, ${N - k}`, p: pfU(f, k - 1, N - k), name: 'One-way ANOVA', statName: 'F' };
  }
  function kruskal(groups) {
    const all = groups.flat(), r = ranks(all), N = all.length; let off = 0, H = 0;
    for (const g of groups) { const rs = sum(r.slice(off, off + g.length)); H += rs ** 2 / g.length; off += g.length; }
    H = (12 / (N * (N + 1))) * H - 3 * (N + 1); const tc = sum(r.ties.map((t) => t ** 3 - t)); H /= 1 - tc / (N ** 3 - N);
    return { stat: H, df: groups.length - 1, p: pchisqU(H, groups.length - 1), name: 'Kruskal-Wallis test', statName: 'H' };
  }
  function pearson(x, y) {
    const n = x.length, mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
    const r = sxy / Math.sqrt(sxx * syy), t = r * Math.sqrt((n - 2) / (1 - r * r)), z = Math.atanh(r), se = 1 / Math.sqrt(n - 3);
    return { stat: r, p: pt2(t, n - 2), lo: Math.tanh(z - 1.96 * se), hi: Math.tanh(z + 1.96 * se), name: 'Pearson correlation', statName: 'r' };
  }
  function spearman(x, y) { const o = pearson(ranks(x), ranks(y)); o.name = 'Spearman correlation'; o.statName = 'ρ'; return o; }

  function inv(A) {
    const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null; [M[c], M[p]] = [M[p], M[c]];
      const d = M[c][c]; for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]; }
    }
    return M.map((r) => r.slice(n));
  }
  // logistic regression by IRLS; X rows without intercept
  function logistic(X, y) {
    const n = X.length, k = X[0] ? X[0].length + 1 : 1, Z = X.map((r) => [1, ...r]);
    let b = new Array(k).fill(0), conv = false, H = null, it = 0;
    for (it = 0; it < 60; it++) {
      const g = new Array(k).fill(0); H = Array.from({ length: k }, () => new Array(k).fill(0));
      for (let i = 0; i < n; i++) {
        let eta = 0; for (let j = 0; j < k; j++) eta += Z[i][j] * b[j];
        const p = 1 / (1 + Math.exp(-eta)), w = Math.max(p * (1 - p), 1e-10);
        for (let j = 0; j < k; j++) { g[j] += Z[i][j] * (y[i] - p); for (let l = j; l < k; l++) H[j][l] += w * Z[i][j] * Z[i][l]; }
      }
      for (let j = 0; j < k; j++) { H[j][j] += 1e-8; for (let l = 0; l < j; l++) H[j][l] = H[l][j]; }
      const Hi = inv(H); if (!Hi) break;
      let step = 0; const nb = b.map((bj, j) => { const d = sum(Hi[j].map((h, l) => h * g[l])); step = Math.max(step, Math.abs(d)); return bj + d; });
      b = nb; if (step < 1e-8) { conv = true; break; }
    }
    const V = H ? inv(H) : null;
    const se = V ? V.map((r, j) => Math.sqrt(Math.max(r[j], 0))) : b.map(() => NaN);
    const big = b.some((x) => Math.abs(x) > 15);
    const pred = Z.map((r) => 1 / (1 + Math.exp(-sum(r.map((z, j) => z * b[j])))));
    return { coef: b, se, p: b.map((x, j) => 2 * (1 - pnorm(Math.abs(x / se[j])))), converged: conv && !big, separation: big, pred, iter: it };
  }
  function ols(X, y) {
    const n = X.length, Z = X.map((r) => [1, ...r]), k = Z[0].length;
    const XtX = Array.from({ length: k }, (_, j) => Array.from({ length: k }, (_, l) => sum(Z.map((r) => r[j] * r[l]))));
    const Xty = Array.from({ length: k }, (_, j) => sum(Z.map((r, i) => r[j] * y[i])));
    const V0 = inv(XtX); if (!V0) return null;
    const b = V0.map((r) => sum(r.map((v, l) => v * Xty[l])));
    const res = Z.map((r, i) => y[i] - sum(r.map((z, j) => z * b[j]))), df = n - k, s2 = sum(res.map((e) => e * e)) / df;
    const se = V0.map((r, j) => Math.sqrt(r[j] * s2)), my = mean(y), sst = sum(y.map((v) => (v - my) ** 2));
    return { coef: b, se, df, p: b.map((x, j) => pt2(x / se[j], df)), r2: 1 - sum(res.map((e) => e * e)) / sst, tq: qt(0.975, df) };
  }
  function twoByTwo(a, b, c, d) { // a exposed events, b exposed non, c unexposed events, d unexposed non
    const cc = [a, b, c, d].some((x) => x === 0) ? 0.5 : 0; const A = a + cc, B = b + cc, C = c + cc, D = d + cc;
    const or = (A * D) / (B * C), seor = Math.sqrt(1 / A + 1 / B + 1 / C + 1 / D);
    const r1 = A / (A + B), r0 = C / (C + D), rr = r1 / r0, serr = Math.sqrt(1 / A - 1 / (A + B) + 1 / C - 1 / (C + D));
    const rd = a / (a + b) - c / (c + d), serd = Math.sqrt(((a / (a + b)) * (1 - a / (a + b))) / (a + b) + ((c / (c + d)) * (1 - c / (c + d))) / (c + d));
    return { or, orLo: Math.exp(Math.log(or) - 1.96 * seor), orHi: Math.exp(Math.log(or) + 1.96 * seor), rr, rrLo: Math.exp(Math.log(rr) - 1.96 * serr), rrHi: Math.exp(Math.log(rr) + 1.96 * serr), rd, rdLo: rd - 1.96 * serd, rdHi: rd + 1.96 * serd, corrected: !!cc };
  }
  function smdCont(x, y) { const s = Math.sqrt((variance(x) + variance(y)) / 2); return s ? (mean(x) - mean(y)) / s : 0; }
  function smdBin(p1, p0) { const s = Math.sqrt((p1 * (1 - p1) + p0 * (1 - p0)) / 2); return s ? (p1 - p0) / s : 0; }
  function km(times, events) { // returns steps [{t, s, atRisk, events}]
    const idx = times.map((t, i) => i).sort((a, b) => times[a] - times[b]); let atRisk = times.length, s = 1; const out = [{ t: 0, s: 1, atRisk }];
    for (let i = 0; i < idx.length;) {
      const t = times[idx[i]]; let d = 0, c = 0; while (i < idx.length && times[idx[i]] === t) { if (events[idx[i]]) d++; else c++; i++; }
      if (d) { s *= 1 - d / atRisk; out.push({ t, s, atRisk, events: d }); } atRisk -= d + c;
    }
    out.medianT = (out.find((p) => p.s <= 0.5) || {}).t; return out;
  }
  const fmtP = (p) => (p == null || !isFinite(p) ? '' : p < 0.001 ? '<0.001' : p < 0.01 ? p.toFixed(3) : p.toFixed(2));
  Object.assign(S, { lgamma, ibeta, gammp, pnorm, qnorm, pt2, qt, pchisqU, pfU, nums, sum, mean, variance, sd, quantile, median, ranks, skew, ttest, pairedT, mannWhitney, wilcoxon, chisq, fisher2, anova, kruskal, pearson, spearman, inv, logistic, ols, twoByTwo, smdCont, smdBin, km, fmtP });
  if (typeof module !== 'undefined' && module.exports) module.exports = S; else root.RTStats = S;
})(typeof window !== 'undefined' ? window : globalThis);
