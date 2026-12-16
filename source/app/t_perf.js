// Harmonizer speed and memory on made-up tables of 10,000, 100,000 and 500,000 rows (node, no browser).
// Times: grouping, approval (which validates and checks the result twice), the approved run, and the whole tool on a 3-column table.
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js');
const C = require('./harmcore.js');
const SM = ['never', 'Never', 'former', 'ex-smoker', 'current', 'Current smoker', 'unk', '', 'Neverr', 'quit 2010', 'Never smoked', 'FORMER'];
const RACE = ['White', 'Black', 'Asian', 'White; Asian', 'Declined', '', 'Unknown', 'black', 'Asian; Black'];
const mb = () => Math.round(process.memoryUsage().heapUsed / 1048576);
const t = (f) => { const a = process.hrtime.bigint(); const r = f(); return [r, Number(process.hrtime.bigint() - a) / 1e6]; };
const sizes = (process.argv[2] || '10000,100000,500000').split(',').map(Number);
console.log('rows | group ms | approve ms | run ms | whole tool (2 columns approved) ms | heap after, MB | peak heap seen, MB');
for (const N of sizes) {
  if (global.gc) global.gc();
  let peak = mb(); const watch = setInterval(() => { peak = Math.max(peak, mb()); }, 5);
  const cells = new Array(N); for (let i = 0; i < N; i++) cells[i] = SM[(i * 7 + (i >> 3)) % SM.length] + (i % 997 === 0 ? ' ' : '');
  const race = new Array(N); for (let i = 0; i < N; i++) race[i] = RACE[(i * 5 + (i >> 4)) % RACE.length];
  const OPT = { col: 'Smoking', fuzzy: 'normal', num9: false };
  const [conf, tg] = t(() => C.confirmAll({ src: 'auto' }, cells, OPT)); peak = Math.max(peak, mb());
  const [ap, ta] = t(() => C.approve(conf, cells, OPT)); peak = Math.max(peak, mb());
  if (!ap.ok) { console.log(N, 'approve failed', JSON.stringify(ap.errors)); continue; }
  const [ex, tr] = t(() => C.execute(cells, ap.recipe, OPT)); peak = Math.max(peak, mb());
  const ROPT = { col: 'Race', fuzzy: 'normal', num9: false };
  const rr = C.approve(C.confirmAll({ src: 'auto', type: 'multi', seps: [';'] }, race, ROPT), race, ROPT);
  const T = { cols: ['ID', 'Smoking', 'Race'], rows: cells.map((c, i) => ['P' + i, c, race[i]]) };
  const [o, tw] = t(() => RT.runTool(RT.byId.harmonize, { main: T }, { cols: ['Smoking', 'Race'], recipes: { Smoking: ap.recipe, Race: rr.ok ? rr.recipe : null }, fuzzy: 'normal', num9: false, out: 'replace' }, {}));
  peak = Math.max(peak, mb()); clearInterval(watch);
  const applied = o.extras.find((e) => e.name === 'Transformation log').table.rows.map((r) => `${r[0]}:${r[2]}`).join(' ');
  console.log(`${N} | ${tg.toFixed(0)} | ${ta.toFixed(0)} | ${tr.toFixed(0)} | ${tw.toFixed(0)} (${applied}${rr.ok ? '' : ', race not approved: ' + rr.errors.map((e) => e.id).join(',')}) | ${mb()} | ${peak} | ok=${ex.ok}`);
}
