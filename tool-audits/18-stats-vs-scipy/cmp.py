# Compares TAL's statistics (st.json) with scipy on the same made-up data.
import json, sys
from scipy import stats
d = json.load(open(sys.argv[1])); D, R = d['data'], d['r']
rows = []
def add(name, tal, ref, what='p'): rows.append((name, what, tal, ref, abs(tal - ref)))
w = stats.ttest_ind(D['a'], D['b'], equal_var=False); add("Welch t", R['welch']['p'], w.pvalue); add("Welch t", R['welch']['stat'], w.statistic, 't')
s = stats.ttest_ind(D['a'], D['b']); add("Student t", R['student']['p'], s.pvalue)
p = stats.ttest_rel(D['post'], D['pre']); add("Paired t", R['paired']['p'], p.pvalue)
m = stats.mannwhitneyu(D['ia'], D['ib'], use_continuity=True, method='asymptotic'); add("Mann-Whitney (ties, asymptotic)", R['mw']['p'], m.pvalue)
m2 = stats.mannwhitneyu(D['a'], D['b'], use_continuity=True, method='asymptotic'); add("Mann-Whitney (asymptotic)", R['mwc']['p'], m2.pvalue)
m3 = stats.mannwhitneyu(D['a'], D['b']); add("Mann-Whitney vs scipy default", R['mwc']['p'], m3.pvalue)
wi = stats.wilcoxon(D['post'], D['pre'], zero_method='wilcox', correction=True, method='approx'); add("Wilcoxon signed-rank (approx)", R['wil']['p'], wi.pvalue)
c = stats.chi2_contingency(D['tab'], correction=False); add("Chi-square 2x3", R['chisq']['p'], c[1])
c2 = stats.chi2_contingency(D['t22'], correction=False); add("Chi-square 2x2 no Yates", R['chisq22']['p'], c2[1])
c3 = stats.chi2_contingency(D['t22'], correction=True); add("Chi-square 2x2 vs Yates (scipy default)", R['chisq22']['p'], c3[1])
f = stats.fisher_exact(D['t2']); add("Fisher 2x2", R['fisher']['p'], f.pvalue)
a = stats.f_oneway(D['a'], D['b'], D['c']); add("ANOVA", R['anova']['p'], a.pvalue)
k = stats.kruskal(D['a'], D['b'], D['c']); add("Kruskal-Wallis", R['kw']['p'], k.pvalue)
pr = stats.pearsonr(D['a'][:20], D['pre']); add("Pearson", R['pearson']['p'], pr.pvalue); add("Pearson", R['pearson']['stat'], pr.statistic, 'r')
ci = pr.confidence_interval(); add("Pearson CI low", R['pearson']['lo'], ci.low, 'ci')
sp = stats.spearmanr(D['ia'], D['ib']); add("Spearman", R['spearman']['p'], sp.pvalue); add("Spearman", R['spearman']['stat'], sp.statistic, 'rho')
for r in rows: print(f"{r[0]:<42} {r[1]:<4} TAL {r[2]:.6g}  scipy {r[3]:.6g}  diff {r[4]:.2g}")
