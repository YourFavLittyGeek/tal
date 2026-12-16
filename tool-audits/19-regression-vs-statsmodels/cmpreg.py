# Compares TAL's logistic regression and OLS (reg.json) with statsmodels on the same made-up data.
import json, sys, numpy as np, statsmodels.api as sm
d = json.load(open(sys.argv[1])); X = sm.add_constant(np.array(d['X'], float))
L = sm.Logit(np.array(d['y']), X).fit(disp=0); O = sm.OLS(np.array(d['yc']), X).fit()
for name, tal, ref in [('logistic coef', d['L']['coef'], L.params), ('logistic SE', d['L']['se'], L.bse), ('logistic p', d['L']['p'], L.pvalues), ('OLS coef', d['O']['coef'], O.params), ('OLS SE', d['O']['se'], O.bse), ('OLS p', d['O']['p'], O.pvalues)]:
    print(f"{name:<14} max abs diff {np.max(np.abs(np.array(tal) - np.array(ref))):.2g}   TAL {np.round(tal, 5).tolist()}   statsmodels {np.round(np.array(ref), 5).tolist()}")
print(f"OLS R2 diff {abs(d['O']['r2'] - O.rsquared):.2g}; logistic converged {d['L']['conv']}")
