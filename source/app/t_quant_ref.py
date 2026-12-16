import os
# Independent reference for TAL's quantiles: NumPy's default (linear, Hyndman-Fan type 7) on the
# fully expanded made-up data, plus Python's statistics.quantiles(method='inclusive') as a second check.
# Writes quant_ref.json; t_quant.js compares TAL against it. Made-up numbers only.
import json, random, statistics
import numpy as np

random.seed(7)
cases = []
def add(name, pairs, ps):
    vals = [v for v, n in pairs for _ in range(n)]
    arr = np.array(vals, dtype=float)
    q = [float(np.quantile(arr, p)) for p in ps]
    st = None
    if len(vals) >= 2 and ps == [0.25, 0.5, 0.75]:
        st = [float(x) for x in statistics.quantiles(vals, n=4, method='inclusive')]
    cases.append({'name': name, 'pairs': pairs, 'ps': ps, 'numpy': q, 'statistics': st, 'n': len(vals)})

P4 = [0.25, 0.5, 0.75]
add('tiny distinct', [[1, 1], [2, 1], [3, 1], [4, 1]], P4)
add('one value', [[5, 1]], P4)
add('two values', [[1, 1], [9, 1]], P4)
add('constant column', [[3.3, 50]], P4)
add('heavy repeats (over the old 1000 cap)', [[0, 5000], [1, 3], [2, 1], [100, 1]], P4)
add('imbalanced counts', [[10, 1], [20, 999], [30, 1]], P4)
add('ties at the cut', [[1, 25], [2, 25], [3, 25], [4, 25]], P4)
add('negative and extreme', [[-1e6, 1], [-3.5, 4], [0, 10], [2.25, 7], [1e9, 1]], P4)
add('decimals', [[0.1, 3], [0.2, 3], [0.3, 4]], [0.1, 0.33, 0.5, 0.9])
add('thirds', [[i, (i % 5) + 1] for i in range(1, 40)], [1/3, 2/3])
add('deciles', [[i * 1.5, (i * 7) % 11 + 1] for i in range(60)], [i / 10 for i in range(1, 10)])
add('ends', [[2, 3], [7, 2], [11, 5]], [0.0, 1.0])
big = {}
for _ in range(20000):
    v = round(random.lognormvariate(1.0, 0.8), 1)
    big[v] = big.get(v, 0) + 1
add('20000 skewed values', sorted([[k, n] for k, n in big.items()]), [0.2, 0.25, 0.5, 0.75, 0.8, 0.95])
json.dump({'reference': 'numpy %s np.quantile (linear = type 7); statistics.quantiles inclusive' % np.__version__, 'cases': cases},
          open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'quant_ref.json'), 'w'), indent=0)
print('wrote', len(cases), 'cases')
