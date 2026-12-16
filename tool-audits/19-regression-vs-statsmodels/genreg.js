// Fits TAL's logistic and OLS on fixed made-up data and prints JSON for a statsmodels comparison.
const St = require('/tmp/a6/app/stats.js');
let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const norm = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const X = [], y = [], yc = [];
for (let i = 0; i < 400; i++) { const age = +(60 + 12 * norm()).toFixed(0), sex = rnd() < 0.5 ? 1 : 0, htn = rnd() < 0.4 ? 1 : 0; const eta = -6 + 0.08 * age + 0.5 * sex + 0.9 * htn; X.push([age, sex, htn]); y.push(rnd() < 1 / (1 + Math.exp(-eta)) ? 1 : 0); yc.push(+(20 + 0.3 * age - 2 * sex + 3 * htn + 5 * norm()).toFixed(2)); }
const L = St.logistic(X, y), O = St.ols(X, yc);
console.log(JSON.stringify({ X, y, yc, L: { coef: L.coef, se: L.se, p: L.p, conv: L.converged }, O: { coef: O.coef, se: O.se, p: O.p, r2: O.r2 } }));
