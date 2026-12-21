/* Lab cleaner engine v2: pure functions, no I/O. Runs in the browser and in Node for tests. */
(function (root) {
  const DAY = 86400000;
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  /* ---------- dates: every date is a "naive" ms value (wall-clock time stored as UTC) ---------- */
  const serialToMs = (n) => Math.round((n - 25569) * DAY);
  const msToSerial = (ms) => ms / DAY + 25569;
  const dayStart = (ms) => Math.floor(ms / DAY) * DAY;

  // order: 'mdy' (US, 03/04 = March 4), 'dmy' (03/04 = 3 April) or 'auto' (US unless the first number is over 12)
  function parseDate(v, order) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds());
    if (typeof v === 'number') return v > 1000 && v < 2958466 ? serialToMs(v) : null;
    let s = String(v).trim();
    if (!s) return null;
    if (/^\d+(\.\d+)?$/.test(s)) { const n = +s; return n > 20000 && n < 80000 ? serialToMs(n) : null; }
    let h = 0, mi = 0, se = 0, m, y, mo, d, yd = 4; // yd: how many digits the year was written with
    const t = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([ap]\.?\s?m\.?)?/i);
    if (t) {
      h = +t[1]; mi = +t[2]; se = +(t[3] || 0);
      if (t[4]) { const pm = /p/i.test(t[4]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
      s = (s.slice(0, t.index) + ' ' + s.slice(t.index + t[0].length)).replace(/[T\s]+$/i, '').trim();
      if (h > 23 || mi > 59 || se > 59) return null;
    }
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/))) {
      const a = +m[1], b = +m[2]; y = +m[3]; yd = m[3].length;
      if (order === 'dmy') { d = a; mo = b; } else if (order === 'mdy') { mo = a; d = b; }
      else { mo = a; d = b; if (mo > 12 && d <= 12) { mo = b; d = a; } }
    }
    else if ((m = s.match(/^(\d{1,2})[-\s]([a-z]{3})[a-z]*\.?[-\s,]+(\d{2,4})\b/i))) { d = +m[1]; mo = MON[m[2].toLowerCase()]; y = +m[3]; yd = m[3].length; }
    else if ((m = s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/i))) { mo = MON[m[1].toLowerCase()]; d = +m[2]; y = +m[3]; }
    else return null;
    // Dec 19 2026 (Last encounter audit LE-3): only a year written with one or two digits (3/14/25) gets 2000 or 1900 added;
    // a four-digit year like 0001 stays year 1 (a placeholder), not 2001.
    if (yd <= 2 && y < 100) y += y < 50 ? 2000 : 1900;
    if (!mo || mo > 12 || d < 1 || d > 31) return null;
    let ms = Date.UTC(y, mo - 1, d, h, mi, se);
    if (y < 100) { const x = new Date(0); x.setUTCFullYear(y, mo - 1, d); x.setUTCHours(h, mi, se, 0); ms = x.getTime(); } // Date.UTC reads years 0-99 as 1900-1999
    if (new Date(ms).getUTCDate() !== d) return null;
    return ms;
  }
  // Looks at text dates like 03/04/2024 and says which order they must be in.
  function detectDateOrder(values) {
    let dmy = 0, mdy = 0, amb = 0, strict = 0, example = '';
    for (const v of values) {
      if (typeof v !== 'string') continue;
      const m = v.trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/);
      if (!m) continue;
      const a = +m[1], b = +m[2];
      if (a > 12 && b <= 12) dmy++; else if (b > 12 && a <= 12) mdy++; else { amb++; if (a !== b && a <= 12 && b <= 12) { strict++; if (!example) example = v.trim(); } }
    }
    // strict: dates whose two numbers differ and are both 12 or less, so the order changes the date (03/04 but not 04/04)
    return { dmy, mdy, amb, strict, example, order: dmy && !mdy ? 'dmy' : mdy && !dmy ? 'mdy' : dmy && mdy ? 'mixed' : amb ? 'unknown' : 'none' };
  }
  const pad = (n) => String(n).padStart(2, '0');
  function fmtDate(ms, withTime) {
    if (ms == null) return '';
    const x = new Date(ms);
    const s = `${String(x.getUTCFullYear()).padStart(4, '0')}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
    return withTime && ms % DAY ? `${s} ${pad(x.getUTCHours())}:${pad(x.getUTCMinutes())}` : s;
  }

  /* ---------- values ---------- */
  const FLAG_TAIL = /(?:\s+\(?|\()(?:HH|LL|H|L|A|AA|C|CRIT|CRITICAL|ABN|ABNORMAL|HIGH|LOW)\)?\s*$/i;
  const NUM = /^(<=|>=|<|>|≤|≥)?\s*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[+-]?\.\d+)$/;
  function parseValue(v) {
    if (v == null || v === '') return { kind: 'blank', num: null, qual: '' };
    if (typeof v === 'number') return isFinite(v) ? { kind: 'num', num: v, qual: '' } : { kind: 'blank', num: null, qual: '' };
    let s = String(v).replace(/ /g, ' ').trim().replace(/^=\s*/, '');
    let prev;
    do { prev = s; s = s.replace(/\s*[*!]+$/, '').replace(FLAG_TAIL, '').trim(); } while (s !== prev && s);
    if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
    const m = s.match(NUM);
    if (!m) return { kind: 'text', num: null, qual: '', text: String(v).trim() };
    const num = parseFloat(m[2].replace(/,/g, ''));
    let qual = (m[1] || '').replace('≤', '<=').replace('≥', '>=');
    return { kind: qual ? 'censored' : 'num', num, qual };
  }

  /* ---------- units ---------- */
  const UNIT_ALIASES = [
    ['10^3/µL', ['10^3/ul', 'x10^3/ul', '10*3/ul', 'x10*3/ul', '10e3/ul', 'x10e3/ul', 'e3/ul', 'k/ul', 'k/mm3', 'thou/ul', 'thou/mm3', 'thous/ul', 'thous/mm3', '10^3/mm3', 'x10^3/mm3', '10(3)/ul', 'x10(3)/ul', 'x1000/ul', '1000/ul', '1000/mm3', 'k/mm^3', 'kcells/ul', '10^3cells/ul', '10^3/microl', 'thousand/ul', 'thousand/mm3', '10^3/ml(cells)']],
    ['10^9/L', ['10^9/l', 'x10^9/l', '10*9/l', 'x10*9/l', '10e9/l', 'x10e9/l', 'e9/l', 'giga/l', 'g/l(cells)', '10(9)/l', 'x10(9)/l', '10^9cells/l']],
    ['/µL', ['/ul', 'cells/ul', '/mm3', 'cells/mm3', 'cell/ul', 'cell/mm3', '/mm^3']],
    ['10^6/µL', ['10^6/ul', 'x10^6/ul', '10*6/ul', 'x10*6/ul', '10e6/ul', 'x10e6/ul', 'e6/ul', 'm/ul', 'mil/ul', 'mill/ul', 'million/ul', '10(6)/ul', 'x10(6)/ul', 'mil/mm3', 'mill/mm3', 'million/mm3', '10^6/mm3']],
    ['10^12/L', ['10^12/l', 'x10^12/l', '10*12/l', 'x10*12/l', '10e12/l', 'x10e12/l', '10(12)/l', 'x10(12)/l', 't/l']],
    ['mg/dL', ['mg/dl', 'mg%', 'mg/100ml', 'mgpercent']], ['g/dL', ['g/dl', 'g%', 'gm%', 'gms%', 'g/100ml']], ['mg/mL', ['mg/ml']], ['g/L', ['g/l']], ['mg/L', ['mg/l']],
    ['µg/dL', ['ug/dl']], ['µg/L', ['ug/l']], ['ng/dL', ['ng/dl']], ['µg/mL', ['ug/ml']],
    ['µmol/L', ['umol/l']], ['mmol/L', ['mmol/l', 'mm/l']], ['nmol/L', ['nmol/l']], ['pmol/L', ['pmol/l']], ['mEq/L', ['meq/l']],
    ['mmol/mol', ['mmol/mol']], ['%', ['%', 'percent', 'pct', '%hb', '%oftotalhb']], ['U/L', ['u/l', 'iu/l', 'unit/l', 'intlu/l', 'iu/litre', 'mu/ml', 'miu/ml']],
    ['µkat/L', ['ukat/l']], ['ng/mL', ['ng/ml']], ['ng/L', ['ng/l']], ['pg/mL', ['pg/ml']], ['s', ['s', 'sec', 'secs', 'second', 'seconds']],
    ['ratio', ['ratio', 'inr', 'index', 'l/l']], ['mm/h', ['mm/h', 'mm/hr', 'mm/hour', 'mm/1h', 'mm/1hr', 'mm/60min']], ['fL', ['fl', 'um3', 'um^3', 'cu/um', 'cumicrons']],
    ['mU/L', ['mu/l', 'miu/l', 'uiu/ml', 'uu/ml', 'uiu/ml', 'mlu/l']],
    ['mL/min/1.73m²', ['ml/min/1.73m2', 'ml/min/1.73m^2', 'ml/min/{1.73_m2}', 'ml/min/1.73', 'ml/min/1.73sqm', 'ml/min/1.73m²', 'ml/min/bsa', 'ml/min/1.73msq']],
    // Dec 18 2026 (the project owner's "Go ahead"): plain mL/min is its own unit (a creatinine clearance), never read as eGFR's mL/min/1.73m²
    ['mL/min', ['ml/min', 'cc/min']],
    ['kU/L', ['ku/l', 'kiu/l', 'u/ml', 'iu/ml']], ['mOsm/kg', ['mosm/kg', 'mosmol/kg', 'mosm/kgh2o', 'mosmol/kgh2o']], ['mmHg', ['mmhg', 'torr']], ['kPa', ['kpa']],
    ['mg/24h', ['mg/24h', 'mg/24hr', 'mg/24hrs', 'mg/24hour', 'mg/24hours', 'mg/day', 'mg/d']], ['g/24h', ['g/24h', 'g/24hr', 'g/24hrs', 'g/24hour', 'g/24hours', 'g/day', 'g/d']],
    ['mg/g', ['mg/g', 'mg/gcreat', 'mg/gcr', 'mg/gcreatinine', 'ug/mg']], ['mg/mmol', ['mg/mmol', 'mg/mmolcreat', 'mg/mmolcr', 'mg/mmolcreatinine']],
    ['pg', ['pg', 'pg/cell', 'picogram']], ['/hpf', ['/hpf', 'hpf', '/hpf(400x)']], ['min', ['min', 'mins', 'minute', 'minutes']], ['fmol/L', ['fmol/l']],
  ];
  const UNIT_MAP = {};
  for (const [canon, keys] of UNIT_ALIASES) for (const k of keys) UNIT_MAP[k] = canon;
  const KNOWN_UNITS = new Set(UNIT_ALIASES.map(([canon]) => canon));
  // Turns the many ways a unit is typed into one key: "micrograms per deciliter", "mcg/dL", "µg/dl" and "ug / dL" all become "ug/dl".
  function unitKey(u) {
    let k = String(u).toLowerCase().normalize('NFKC')
      .replace(/[µμ]/g, 'u').replace(/×/g, 'x').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => '^' + '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c))
      .replace(/\bper\b/g, '/').replace(/\bcubic\s*(?:milli\s*met(?:er|re)s?|mm)\b|\bcu\.?\s*mm\b|\bc\.?mm\b/g, 'mm3')
      .replace(/\binternational\s*units?\b/g, 'iu').replace(/\bthousands?\b/g, 'thou').replace(/\bmillions?\b/g, 'mil')
      .replace(/\b10\s*(?:\^|\*|e|exp)?\s*\(?\s*(3|6|9|12)\s*\)?\s*(?=\/|cells|$)/g, '10^$1');
    k = k.replace(/\s+/g, '').replace(/(?<!\d)\.|\.(?!\d)/g, '')
      .replace(/micro(?=[a-z])/g, 'u').replace(/milli(?=[a-z])/g, 'm').replace(/nano(?=[a-z])/g, 'n').replace(/pico(?=[a-z])/g, 'p').replace(/kilo(?=[a-z])/g, 'k')
      .replace(/\bcc\b|(?<=\d)cc\b|^cc(?=\/)/g, 'ml').replace(/deci(?=l)/g, 'd').replace(/lit(?:er|re)s?|ltr/g, 'l').replace(/grams?|gms?(?=\/|$)|gr(?=\/)/g, 'g').replace(/moles?/g, 'mol').replace(/equivalents?|equiv/g, 'eq').replace(/units?/g, 'u').replace(/katal/g, 'kat')
      .replace(/mc(?=g|l\b|mol|iu|kat|u\/)/g, 'u').replace(/mcl$/, 'ul')
      .replace(/(mg|ug|ng|pg|g|mmol|umol|nmol|pmol|meq|iu|u)s(?=\/|$)/g, '$1')
      .replace(/\/dl\w+$/, '/dl').replace(/\^/g, '^')
      .replace(/\((?:calc|calculated|est|estimated|meas|measured)\)$/, '').replace(/\*+$/, '');
    return k;
  }
  function normUnit(u) {
    if (u == null) return '';
    const raw = String(u).trim();
    if (!raw) return '';
    const k = unitKey(raw);
    return UNIT_MAP[k] || UNIT_MAP[k.replace(/^x/, '')] || UNIT_MAP[k.replace(/cells?/, '')] || raw;
  }
  // Optimal string alignment distance (a typo, a missing or extra letter, or two swapped letters each count 1).
  function editDist(a, b) {
    const m = a.length, n = b.length;
    if (Math.abs(m - n) > 2) return 9;
    const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  // How a unit on a row is read for one lab: same unit, converted, a misspelling of a unit this lab uses, missing, or unknown.
  function resolveUnit(rawUnit, a) {
    const raw = rawUnit == null ? '' : String(rawUnit).trim();
    const u = normUnit(raw);
    // Labs second pass, fix B: a blank unit is never assumed. For a lab TAL does not recognise, a unit TAL knows is used as written,
    // and a unit it does not know is unrecognised.
    if (!a) return raw ? { unit: u, how: KNOWN_UNITS.has(u) ? 'as is' : 'unknown' } : { unit: '', how: 'missing' };
    if (!raw) return a.unitless ? { unit: a.unit, how: 'nounit' } : { unit: '', how: 'missing' };
    const ok = [a.unit, ...Object.keys(a.conv)];
    if (ok.includes(u)) return { unit: u, how: u === a.unit ? 'same' : 'convert' };
    // A real unit this lab has no conversion for (mg/L for a lab kept in mg/dL, nmol/L, ...) is not a misspelling:
    // it is left out as unrecognised, never read as a nearby unit.
    if (KNOWN_UNITS.has(u)) return { unit: u, how: 'notconv' };
    // a misspelling of one of this lab's units: only if exactly one unit is that close
    const key = unitKey(raw);
    if (key.length >= 3) {
      const hits = new Set();
      for (const [canon, keys] of UNIT_ALIASES) if (ok.includes(canon)) for (const k of keys) { const lim = k.length >= 6 ? 2 : 1; if (k.length >= 3 && editDist(key, k) <= lim) hits.add(canon); }
      if (hits.size === 1) { const c = [...hits][0]; return { unit: c, how: c === a.unit ? 'spelling' : 'spelling+convert' }; }
    }
    return { unit: u, how: 'unknown' };
  }

  // Default plausible ranges. They catch values that cannot be real (typing errors, a wrong unit, 1,000,000), not abnormal results,
  // so they sit well outside clinical ranges. src says where each limit comes from.
  // ratios and look-alike names that must not be read as the single test they mention
  const BUNCR_RE = /ratio|(?:\bbun|urea(?:\s*nitrogen)?)\s*(?:\/|:|to\b)\s*(?:creat|\bcr\b)/i;
  const RATIO_RE = /ratio|\b(?:hdl|ldl|chol\w*|tc)\s*\/\s*(?:hdl|ldl|chol\w*)\b/i;
  const NO_DEFAULT = 'No default plausible range yet; type one to use it';
  const ANALYTES = [
    { id: 'buncr', name: 'BUN/Creatinine ratio', re: /(?:\bbun|urea(?:\s*nitrogen)?)\s*(?:\/|:|to\b|-)\s*(?:creat\w*|\bcr\b)/i, unit: 'ratio', conv: {}, min: null, max: null, unitless: true, src: NO_DEFAULT },
    { id: 'nonhdl', name: 'Non-HDL cholesterol', re: /non.?hdl|non.?high density/i, unit: 'mg/dL', conv: { 'mmol/L': 38.67, 'mg/L': 0.1 }, min: null, max: null, src: NO_DEFAULT },
    { id: 'ica', name: 'Calcium, ionized', re: /(?:ionized|ionised|free)\s*(?:calcium|\bca\b)|(?:calcium|\bca\b),?\s*(?:ionized|ionised|free)\b|\bica\b/i, unit: 'mmol/L', conv: { 'mg/dL': 1 / 4.008, 'mEq/L': 0.5, 'mg/L': 1 / 40.078 }, min: null, max: null, src: NO_DEFAULT },
    { id: 'urea', name: 'Urea', re: /\burea\b/i, not: /nitrogen|\bbun\b|ratio|\/|creat/i, unit: 'mmol/L', conv: { 'mg/dL': 1 / 6.006, 'g/L': 1000 / 60.06, 'mg/L': 1 / 60.06 }, min: null, max: null, src: NO_DEFAULT },
    { id: 'egfr', name: 'eGFR', re: /\begfr\b|\bgfr\b|glomerular/i, unit: 'mL/min/1.73m²', conv: {}, min: 0, max: 250, norm: [60, 120], src: 'Judgement' },
    { id: 'hba1c', name: 'HbA1c', re: /a1c|glycated|glycosylated/i, unit: '%', conv: { 'mmol/mol': (x) => x * 0.09148 + 2.152 }, min: 3, max: 20, norm: [4, 5.6], src: 'Judgement' },
    { id: 'anc', name: 'Neutrophils (absolute)', re: /\banc\b|neutrophil|\bneut\b|\bsegs?\b/i, not: /%|percent|\bpct\b|ratio/i, unit: '10^3/µL', conv: { '10^9/L': 1, '/µL': 0.001 }, min: 0, max: 500, norm: [1.5, 8], src: 'Judgement' },
    { id: 'alc', name: 'Lymphocytes (absolute)', re: /\balc\b|lymphocyte|\blymphs?\b/i, not: /%|percent|\bpct\b|ratio|atypical|reactive/i, unit: '10^3/µL', conv: { '10^9/L': 1, '/µL': 0.001 }, min: 0, max: 1000, norm: [1, 4], src: 'Judgement; chronic lymphocytic leukaemia counts can be very high' },
    { id: 'platelets', name: 'Platelets', re: /platelet|\bplt\b|\bplts\b/i, not: /mean platelet|\bmpv\b|function|antibod|aggregation/i, unit: '10^3/µL', conv: { '10^9/L': 1, '/µL': 0.001 }, min: 0, max: 5000, norm: [150, 450], src: 'A Mayo series of extreme thrombocytosis used over 1,000 as its cut-off (Mayo Clin Proc 2019;94:1542-50); MIMIC-III code removes over 10,000' },
    { id: 'wbc', name: 'WBC', re: /\bwbc\b|white blood|leukocyte|leucocyte/i, unit: '10^3/µL', conv: { '10^9/L': 1, '/µL': 0.001 }, min: 0, max: 1000, norm: [4, 11], src: 'MIMIC-III code removes over 1,000' },
    { id: 'rbc', name: 'RBC', re: /\brbc\b|red blood cell/i, not: /distribution|\brdw\b/i, unit: '10^6/µL', conv: { '10^12/L': 1 }, min: 0.5, max: 10, norm: [4, 6], src: 'Judgement' },
    { id: 'hgb', name: 'Hemoglobin', re: /hemoglobin|haemoglobin|\bhgb\b|\bhb\b/i, not: /a1c|glycated|glycosylated|\bmch|corpuscular/i, unit: 'g/dL', conv: { 'g/L': 0.1, 'mmol/L': 1.611 }, min: 1, max: 25, norm: [12, 17], src: 'Survival with 2 g/dL reported (World J Gastrointest Surg 2013;5:252-5); MIMIC-III code removes over 50' },
    { id: 'hct', name: 'Hematocrit', re: /hematocrit|haematocrit|\bhct\b/i, unit: '%', conv: { 'ratio': 100 }, min: 3, max: 75, norm: [36, 50], src: 'Judgement; MIMIC-III code removes over 100' },
    { id: 'mcv', name: 'MCV', re: /\bmcv\b|mean corpuscular volume|mean cell volume/i, unit: 'fL', conv: {}, min: 40, max: 160, norm: [80, 100], src: 'Judgement' },
    { id: 'inr', name: 'INR', re: /\binr\b|international normali/i, unit: 'ratio', conv: {}, min: 0.5, max: 50, unitless: true, norm: [0.8, 1.2], src: 'MIMIC-III code removes over 50' },
    { id: 'aptt', name: 'aPTT', re: /\bptt\b|\baptt\b|partial thromboplastin/i, unit: 's', conv: {}, min: 10, max: 150, norm: [25, 35], src: 'MIMIC-III code removes over 150; raise it if your lab reports higher' },
    { id: 'pt', name: 'PT', re: /prothrombin time|\bpt\b|\bprotime\b/i, unit: 's', conv: {}, min: 5, max: 150, norm: [11, 13.5], src: 'MIMIC-III code removes over 150' },
    { id: 'fibrinogen', name: 'Fibrinogen', re: /fibrinogen/i, unit: 'mg/dL', conv: { 'g/L': 100, 'mg/L': 0.1 }, min: 20, max: 2000, norm: [200, 400], src: 'Judgement' },
    { id: 'creat', name: 'Creatinine', re: /creatinine|\bcreat\b|\bcr\b/i, not: /clearance|kinase|ratio|(?:\bbun|urea(?:\s*nitrogen)?)\s*(?:\/|:|to\b)/i, unit: 'mg/dL', conv: { 'µmol/L': 1 / 88.4, 'mmol/L': 1000 / 88.4, 'mg/L': 0.1 }, min: 0.05, max: 80, norm: [0.6, 1.2], src: 'Highest reported 73.8 mg/dL (Case Rep Nephrol 2021); MIMIC-III code removes over 150' },
    { id: 'bun', name: 'BUN', re: /\bbun\b|urea nitrogen/i, not: BUNCR_RE, unit: 'mg/dL', conv: { 'mmol/L': 2.801, 'mg/L': 0.1 }, min: 1, max: 300, norm: [7, 20], src: 'MIMIC-III code removes over 300' },
    { id: 'glucose', name: 'Glucose', re: /glucose|\bglu\b/i, not: /tolerance|\bgtt\b|6-phosphate|g6pd/i, unit: 'mg/dL', conv: { 'mmol/L': 18.016, 'mg/L': 0.1 }, min: 5, max: 2700, norm: [70, 100], src: 'Highest recorded 2,656 mg/dL (Guinness World Records, 2008)' },
    { id: 'na', name: 'Sodium', re: /sodium|\bna\b/i, unit: 'mmol/L', conv: { 'mEq/L': 1 }, min: 90, max: 260, norm: [135, 145], src: 'Survival at 99 reported (acutecaretesting.org case); 254 reported (Int Urol Nephrol 2015;47:871-2); MIMIC-III code removes over 200' },
    { id: 'k', name: 'Potassium', re: /potassium|\bk\b/i, not: /vitamin|\bvit\b/i, unit: 'mmol/L', conv: { 'mEq/L': 1 }, min: 1, max: 15, norm: [3.5, 5], src: 'Highest in a survivor 14.0 (South Med J 2005;98:729-32); MIMIC-III code removes over 30' },
    { id: 'cl', name: 'Chloride', re: /chloride|\bcl\b/i, unit: 'mmol/L', conv: { 'mEq/L': 1 }, min: 50, max: 180, norm: [98, 107], src: 'Judgement' },
    { id: 'hco3', name: 'Bicarbonate', re: /bicarb|\bhco3\b|\bco2\b|carbon dioxide/i, not: /partial|\bpco2\b/i, unit: 'mmol/L', conv: { 'mEq/L': 1 }, min: 2, max: 60, norm: [22, 29], src: 'Judgement' },
    { id: 'ca', name: 'Calcium', re: /calcium|\bca\b/i, not: /ionized|ionised|\bfree\b|\bica\b|\bca\s*-?\s*\d|cancer antigen|carbohydrate antigen|creatinine/i, unit: 'mg/dL', conv: { 'mmol/L': 4.008, 'mEq/L': 2.004, 'mg/L': 0.1 }, min: 2, max: 20, norm: [8.5, 10.5], src: 'Judgement' },
    { id: 'mg', name: 'Magnesium', re: /magnesium|\bmg\b(?!\s*\/)/i, unit: 'mg/dL', conv: { 'mmol/L': 2.431, 'mEq/L': 1.215, 'mg/L': 0.1 }, min: 0.3, max: 10, norm: [1.7, 2.2], src: 'Judgement' },
    { id: 'phos', name: 'Phosphorus', re: /phosphorus|phosphate|\bphos\b|\bpo4\b/i, not: /alkaline|phosphatase|\balk\b/i, unit: 'mg/dL', conv: { 'mmol/L': 3.097, 'mg/L': 0.1 }, min: 0.2, max: 25, norm: [2.5, 4.5], src: 'Judgement' },
    { id: 'alb', name: 'Albumin', re: /albumin/i, not: /micro|ratio|globulin|prealbumin/i, unit: 'g/dL', conv: { 'g/L': 0.1 }, min: 0.5, max: 10, norm: [3.5, 5], src: 'MIMIC-III code removes over 10' },
    { id: 'tprot', name: 'Total protein', re: /total protein|protein,?\s*total|\btp\b/i, unit: 'g/dL', conv: { 'g/L': 0.1 }, min: 1, max: 20, norm: [6, 8.3], src: 'Judgement' },
    { id: 'bili', name: 'Bilirubin', re: /bilirubin|\bbili\b|\btbil\b/i, not: /direct|indirect|conjugated|\bdbil\b/i, unit: 'mg/dL', conv: { 'µmol/L': 1 / 17.1, 'mg/L': 0.1 }, min: 0, max: 150, norm: [0.1, 1.2], src: 'MIMIC-III code removes over 150' },
    { id: 'alt', name: 'ALT', re: /\balt\b|alanine amino|\bsgpt\b/i, unit: 'U/L', conv: { 'µkat/L': 60 }, min: 0, max: 20000, norm: [7, 56], src: 'Judgement' },
    { id: 'ast', name: 'AST', re: /\bast\b|aspartate amino|\bsgot\b/i, unit: 'U/L', conv: { 'µkat/L': 60 }, min: 0, max: 20000, norm: [10, 40], src: 'Judgement' },
    { id: 'alp', name: 'Alkaline phosphatase', re: /alkaline phos|\balk\.?\s*phos|\balp\b|phosphatase,?\s*alk/i, unit: 'U/L', conv: { 'µkat/L': 60 }, min: 0, max: 10000, norm: [40, 130], src: 'Judgement' },
    { id: 'ggt', name: 'GGT', re: /\bggt\b|gamma.?glutamyl|\bgamma.?gt\b/i, unit: 'U/L', conv: { 'µkat/L': 60 }, min: 0, max: 10000, norm: [9, 48], src: 'Judgement' },
    { id: 'ldh', name: 'LDH', re: /\bldh\b|lactate dehydrogenase|lactic dehydrogenase/i, unit: 'U/L', conv: { 'µkat/L': 60 }, min: 0, max: 50000, norm: [140, 280], src: 'Judgement' },
    { id: 'lactate', name: 'Lactate', re: /lactate|lactic acid|\blactic\b/i, not: /dehydrogenase|\bldh\b/i, unit: 'mmol/L', conv: { 'mg/dL': 1 / 9.008, 'mEq/L': 1 }, min: 0.1, max: 50, norm: [0.5, 2.2], src: 'MIMIC-III code removes over 50' },
    { id: 'ck', name: 'CK', re: /\bck\b|\bcpk\b|creatine kinase|creatine phosphokinase/i, not: /\bmb\b|ck-?mb|isoenzyme/i, unit: 'U/L', conv: { 'µkat/L': 60 }, min: 0, max: 1000000, norm: [30, 200], src: 'Judgement; rhabdomyolysis can reach the hundreds of thousands' },
    { id: 'ntbnp', name: 'NT-proBNP', re: /nt.?pro.?bnp|n.?terminal/i, unit: 'pg/mL', conv: { 'ng/L': 1, 'pmol/L': 8.457 }, min: 0, max: 100000, norm: [0, 125], src: 'Judgement' },
    { id: 'bnp', name: 'BNP', re: /\bbnp\b|natriuretic/i, not: /nt.?pro|n.?terminal/i, unit: 'pg/mL', conv: { 'ng/L': 1, 'pmol/L': 3.47 }, min: 0, max: 50000, norm: [0, 100], src: 'Judgement' },
    { id: 'ldl', name: 'LDL', re: /\bldl\b|low density/i, not: RATIO_RE, unit: 'mg/dL', conv: { 'mmol/L': 38.67, 'mg/L': 0.1 }, min: 1, max: 1000, norm: [0, 130], src: 'Judgement' },
    { id: 'hdl', name: 'HDL', re: /\bhdl\b|high density/i, not: /non.?hdl|non.?high density|ratio|\b(?:hdl|ldl|chol\w*|tc)\s*\/\s*(?:hdl|ldl|chol\w*)\b/i, unit: 'mg/dL', conv: { 'mmol/L': 38.67, 'mg/L': 0.1 }, min: 1, max: 300, norm: [40, 60], src: 'Judgement' },
    { id: 'chol', name: 'Total cholesterol', re: /cholesterol/i, not: /\bldl\b|\bhdl\b|low density|high density|non.?hdl|ratio/i, unit: 'mg/dL', conv: { 'mmol/L': 38.67, 'mg/L': 0.1 }, min: 20, max: 2000, norm: [125, 200], src: 'Judgement' },
    { id: 'tg', name: 'Triglycerides', re: /triglycer|\btg\b|\btrig\b/i, unit: 'mg/dL', conv: { 'mmol/L': 88.57, 'mg/L': 0.1 }, min: 5, max: 20000, norm: [0, 150], src: 'Judgement' },
    { id: 'crp', name: 'CRP', re: /\bcrp\b|c-reactive|c reactive/i, unit: 'mg/L', conv: { 'mg/dL': 10 }, min: 0, max: 700, norm: [0, 10], src: 'Judgement' },
    { id: 'esr', name: 'ESR', re: /\besr\b|sedimentation/i, unit: 'mm/h', conv: {}, min: 0, max: 200, norm: [0, 20], src: 'Judgement' },
    { id: 'ferritin', name: 'Ferritin', re: /ferritin/i, unit: 'ng/mL', conv: { 'µg/L': 1, 'pmol/L': 1 / 2.247 }, min: 0, max: 200000, norm: [20, 300], src: 'Judgement' },
    { id: 'tsh', name: 'TSH', re: /\btsh\b|thyroid stimulating|thyrotropin/i, unit: 'mU/L', conv: {}, min: 0, max: 500, norm: [0.4, 4], src: 'Judgement' },
    { id: 'ft4', name: 'Free T4', re: /free t4|\bft4\b|free thyroxine|t4,?\s*free/i, unit: 'ng/dL', conv: { 'pmol/L': 1 / 12.87 }, min: 0, max: 20, norm: [0.8, 1.8], src: 'Judgement' },
  ];
  for (const a of ANALYTES) if (a.src === 'Judgement') a.src = 'Clinical judgement: wide enough for real extremes, meant to catch typing and unit errors';
  const ANALYTE_BY_ID = Object.fromEntries(ANALYTES.map((a) => [a.id, a]));
  // Unit review (Dec 2026): where each conversion factor comes from. A factor with no source here is never offered as
  // "Convert" in the unit review, so a researcher only converts with a factor that can be checked.
  const SRC_LC = 'LabCorp, SI unit conversion table';
  const SRC_MK = 'Merck Manual, SI unit converter';
  const SRC_DEF = 'exact, from the definition of the units';
  const SRC_DK = 'sundhed.dk Lægehåndbogen, unit conversion table';
  const SRC_NGSP = 'NGSP, IFCC to NGSP master equation (Hoelzel et al., Clin Chem 2004)';
  const mm = (what, g) => `calculated from the molar mass of ${what} (${g} g/mol, IUPAC)`;
  const eq = (what, z, g) => `exact from the definition of mEq (charge ${z})${g ? ' and the atomic mass of ' + what + ' (' + g + ' g/mol, IUPAC)' : ''}`;
  const CONV_SRC = {
    'nonhdl|mmol/L': SRC_LC + ' (cholesterol, 38.61; TAL uses 38.67 from the molar mass 386.65 g/mol, 0.2% apart)', 'nonhdl|mg/L': SRC_DEF,
    'ica|mg/dL': SRC_MK + ' (ionized calcium mg/dL × 0.25 = mmol/L; TAL uses 1/4.008)', 'ica|mEq/L': eq('calcium', 2), 'ica|mg/L': mm('calcium', 40.078),
    'urea|mg/dL': mm('urea', 60.06), 'urea|g/L': mm('urea', 60.06), 'urea|mg/L': mm('urea', 60.06),
    'hba1c|mmol/mol': SRC_NGSP,
    'anc|10^9/L': SRC_DEF, 'anc|/µL': SRC_DEF, 'alc|10^9/L': SRC_DEF, 'alc|/µL': SRC_DEF, 'platelets|10^9/L': SRC_DEF, 'platelets|/µL': SRC_DEF, 'wbc|10^9/L': SRC_DEF, 'wbc|/µL': SRC_DEF,
    'rbc|10^12/L': SRC_DEF,
    'hgb|g/L': SRC_DEF, 'hgb|mmol/L': SRC_DK + ' (mmol/L × 1.61 = g/dL; TAL uses 1.611)',
    'hct|ratio': SRC_DEF,
    'fibrinogen|g/L': SRC_DEF, 'fibrinogen|mg/L': SRC_DEF,
    'creat|µmol/L': SRC_LC + ' (mg/dL × 88.4 = µmol/L)', 'creat|mmol/L': SRC_LC + ' (88.4) and the definition of the units', 'creat|mg/L': SRC_DEF,
    'bun|mmol/L': SRC_LC + ' (mg/dL × 0.357 = mmol/L; TAL uses 2.801)', 'bun|mg/L': SRC_DEF,
    'glucose|mmol/L': SRC_LC + ' (18.02; TAL uses 18.016)', 'glucose|mg/L': SRC_DEF,
    'na|mEq/L': SRC_LC + ' (mEq/L = mmol/L)', 'k|mEq/L': SRC_LC + ' (mEq/L = mmol/L)', 'cl|mEq/L': SRC_LC + ' (mEq/L = mmol/L)', 'hco3|mEq/L': SRC_LC + ' (mEq/L = mmol/L)',
    'ca|mmol/L': SRC_LC + ' (mg/dL × 0.25 = mmol/L; TAL uses 4.008)', 'ca|mEq/L': eq('calcium', 2, 40.078), 'ca|mg/L': SRC_DEF,
    'mg|mmol/L': SRC_LC + ' (2.43; TAL uses 2.431)', 'mg|mEq/L': eq('magnesium', 2, 24.305), 'mg|mg/L': SRC_DEF,
    'phos|mmol/L': SRC_LC + ' (3.10; TAL uses 3.097)', 'phos|mg/L': SRC_DEF,
    'alb|g/L': SRC_LC + ' (g/dL × 10 = g/L)', 'tprot|g/L': SRC_LC + ' (g/dL × 10 = g/L)',
    'bili|µmol/L': SRC_LC + ' (mg/dL × 17.1 = µmol/L)', 'bili|mg/L': SRC_DEF,
    'alt|µkat/L': SRC_MK + ' (U/L × 0.01667 = µkat/L)', 'ast|µkat/L': SRC_MK + ' (U/L × 0.01667 = µkat/L)', 'alp|µkat/L': SRC_MK + ' (U/L × 0.01667 = µkat/L)', 'ggt|µkat/L': SRC_MK + ' (U/L × 0.01667 = µkat/L)', 'ldh|µkat/L': SRC_MK + ' (U/L × 0.01667 = µkat/L)', 'ck|µkat/L': SRC_MK + ' (U/L × 0.01667 = µkat/L)',
    'lactate|mg/dL': SRC_LC + ' (lactic acid, 9.01; TAL uses 9.008)', 'lactate|mEq/L': eq('lactate', 1),
    'ntbnp|ng/L': SRC_DEF, 'ntbnp|pmol/L': SRC_DK + ' (ng/L × 0.118 = pmol/L; TAL uses 8.457)', 'bnp|ng/L': SRC_DEF,
    'ldl|mmol/L': SRC_LC + ' (38.61; TAL uses 38.67)', 'ldl|mg/L': SRC_DEF, 'hdl|mmol/L': SRC_LC + ' (38.61; TAL uses 38.67)', 'hdl|mg/L': SRC_DEF,
    'chol|mmol/L': SRC_LC + ' (38.61; TAL uses 38.67)', 'chol|mg/L': SRC_DEF,
    'tg|mmol/L': SRC_LC + ' (88.5; TAL uses 88.57)', 'tg|mg/L': SRC_DEF,
    'crp|mg/dL': SRC_DEF,
    'ferritin|µg/L': SRC_LC + ' (ng/mL = µg/L)', 'ferritin|pmol/L': SRC_MK + ' (ng/mL × 2.247 = pmol/L)',
    'ft4|pmol/L': SRC_LC + ' (ng/dL × 12.9 = pmol/L; TAL uses 12.87)',
  };
  const factorText = (c, from, to) => (typeof c === 'function' ? `${from} → ${to} by formula` : `×${tidyN(c)} (${from} → ${to})`);
  const tidyN = (x) => Number(Number(x).toPrecision(6));
  // The conversion TAL can offer for one lab and one unit: the factor and its source, or null when there is none with a source.
  function convInfo(a, unit, toUnit) {
    if (!unit) return null;
    const to = a ? a.unit : toUnit;
    if (a && a.conv && a.conv[unit] != null && CONV_SRC[a.id + '|' + unit]) { const c = a.conv[unit]; return { unit, factor: c, text: factorText(c, unit, a.unit), src: CONV_SRC[a.id + '|' + unit] }; }
    const pf = to ? prefixFactor(unit, to) : null;
    if (pf == null) return null;
    return { unit, factor: pf, text: factorText(pf, unit, to), src: DIM[unit][0] === 'pressure' ? SRC_MMHG : DIM[unit][0] === 'time' ? 'exact, from the definition of the minute (60 s)' : SRC_PREFIX, prefix: true };
  }
  const applyConv0 = (c, x) => (typeof c === 'function' ? c(x) : x * c);
  // the project owner, Dec 18 2026 round 2: "TAL didn't offer to convert them". Units of the same kind (mass per volume, amount per volume,
  // cells per volume) convert exactly by the definition of the metric prefixes, for any lab. A mass unit is never converted to an
  // amount unit (that needs a molar mass), so those still need a listed factor above.
  const DIM = { 'g/L': ['mass', 1], 'g/dL': ['mass', 10], 'mg/mL': ['mass', 1], 'mg/dL': ['mass', 1e-2], 'mg/L': ['mass', 1e-3], 'µg/mL': ['mass', 1e-3], 'µg/dL': ['mass', 1e-5], 'µg/L': ['mass', 1e-6], 'ng/mL': ['mass', 1e-6], 'ng/dL': ['mass', 1e-8], 'ng/L': ['mass', 1e-9], 'pg/mL': ['mass', 1e-9],
    'mmol/L': ['amount', 1e-3], 'µmol/L': ['amount', 1e-6], 'nmol/L': ['amount', 1e-9], 'pmol/L': ['amount', 1e-12],
    '10^9/L': ['cells', 1e9], '10^3/µL': ['cells', 1e9], '/µL': ['cells', 1e6], '10^6/µL': ['cells', 1e12], '10^12/L': ['cells', 1e12],
    'fmol/L': ['amount', 1e-15],
    // units of activity (U, IU) per volume: mU/L (= µIU/mL), U/L (= mIU/mL), kU/L (= U/mL = IU/mL)
    'mU/L': ['activity', 1e-3], 'U/L': ['activity', 1], 'kU/L': ['activity', 1e3],
    'mg/24h': ['per day', 1e-3], 'g/24h': ['per day', 1], 's': ['time', 1], 'min': ['time', 60],
    // pressure: 1 mmHg = 133.322387415 Pa by definition
    'kPa': ['pressure', 1000], 'mmHg': ['pressure', 133.322387415] };
  const SRC_MMHG = 'exact, from the definition of the millimetre of mercury (1 mmHg = 133.322387415 Pa)';
  const SRC_PREFIX = 'exact, from the definition of the metric prefixes (same kind of unit)';
  function prefixFactor(from, to) {
    const f = DIM[from], t = DIM[to];
    if (!f || !t || f[0] !== t[0] || from === to) return null;
    return Number((f[1] / t[1]).toPrecision(12));
  }
  // The group a unit falls in for the unit review. Spellings that are the same unit ("g/dl", "gm/dL", "g%") share one group,
  // keyed by the standard unit; a unit TAL does not know, or only a spelling guess, keeps its own group; a blank unit is ''.
  function unitGroup(rawUnit, a, toUnit) {
    const raw = rawUnit == null ? '' : String(rawUnit).trim();
    const ru = resolveUnit(raw, a);
    const to = a ? a.unit : toUnit ? normUnit(toUnit) : '';
    const conv = (u) => { const ci = convInfo(a, u, to); return ci ? { ...ci, example: (x) => tidyN(applyConv0(ci.factor, x)) } : null; };
    if (!raw) return { key: '', label: '(no unit)', unit: '', how: ru.how, convert: null, guess: '', isDefault: !!(a && a.unitless) };
    const n = normUnit(raw);
    const known = KNOWN_UNITS.has(n);
    const how = ru.how;
    // a known unit of the same kind as the standard unit converts by the metric prefixes, for a lab TAL knows or not
    const convertU = how === 'convert' || how === 'spelling+convert' ? ru.unit : known && to && n !== to && prefixFactor(n, to) != null ? n : '';
    return { key: known ? n : '~' + unitKey(raw), label: known ? n : raw, unit: known ? n : raw, how, convert: convertU ? conv(convertU) : null, guess: how.startsWith('spelling') ? ru.unit : '', isDefault: !!(a && known && n === a.unit) };
  }
  // Results from a specimen other than blood (urine, CSF, other body fluids) have other units and limits, so they are never mapped to a blood test.
  const SPECIMEN = [['urine', /\burine\b|\burin\b|\bur\b|\bu-|\b24\s*h(?:ou)?r?\b|\bspot\b/i], ['CSF', /\bcsf\b|cerebrospinal|spinal fluid/i], ['other fluid', /pleural|peritoneal|ascit|synovial|joint fluid|body fluid|\bfluid\b|\bdrain|dialysate|\bstool\b|fecal|faecal|\bsweat\b|\bbal\b|bronch/i]];
  function specimenOf(name) { const s = String(name || ''); for (const [k, re] of SPECIMEN) if (re.test(s)) return k; return ''; }
  function detectAnalyte(name) {
    const s = String(name || '');
    if (specimenOf(s)) return '';
    for (const a of ANALYTES) if (a.re.test(s) && !(a.not && a.not.test(s))) return a.id;
    return '';
  }
  const applyConv = (c, x) => (typeof c === 'function' ? c(x) : x * c);
  const tidy = (x) => (x == null || !isFinite(x) ? x : Number(Number(x).toPrecision(6)));
  const round = (x, dp) => (x == null ? null : Math.round(x * 10 ** dp) / 10 ** dp);

  /* ---------- reference range ---------- */
  function parseRange(r) {
    if (r == null || r === '') return null;
    const s = String(r).replace(/ /g, ' ').trim();
    let m;
    if ((m = s.match(/^([+-]?\d*\.?\d+)\s*(?:-|–|—|to)\s*([+-]?\d*\.?\d+)/i))) return { low: +m[1], high: +m[2] };
    if ((m = s.match(/^(?:<=|<|≤)\s*(\d*\.?\d+)/))) return { low: null, high: +m[1] };
    if ((m = s.match(/^(?:>=|>|≥)\s*(\d*\.?\d+)/))) return { low: +m[1], high: null };
    return null;
  }

  /* ---------- helpers ---------- */
  // Labs second pass (Dec 2026), fix A: an ID is text. Trimmed at the ends only; leading zeros, letters, letter case, inner spaces
  // and decimals are kept; numbers are never rounded. A digits-only text ID ending in ".0" loses the ".0" (the rule the project owner approved
  // for the Sheet merger, Dec 15). A blank never matches. No arithmetic is used.
  function normMrn(v) {
    if (v == null) return '';
    if (typeof v === 'number') return isFinite(v) ? String(v) : '';
    if (typeof v === 'boolean') return String(v);
    return String(v).trim().replace(/^(\d+)\.0+$/, '$1');
  }
  // What needs a look about an ID: stored as a number (zeros may already be lost), or trimmed spaces.
  function idNoteOf(v) {
    if (typeof v === 'number') return 'ID stored as a number in the file (leading zeros, if it had any, cannot be recovered)';
    if (typeof v === 'string' && v !== v.trim() && v.trim()) return 'spaces at the start or end of the ID were removed';
    return '';
  }
  // IDs that look alike but are kept apart: same apart from leading zeros, or same apart from letter case.
  function idClashes(ids) {
    const z = new Map(), c = new Map();
    for (const id of ids) {
      if (!id) continue;
      if (/^\d+$/.test(id)) { const k = id.replace(/^0+(?=\d)/, ''); (z.get(k) || z.set(k, new Set()).get(k)).add(id); }
      const k2 = id.toLowerCase(); (c.get(k2) || c.set(k2, new Set()).get(k2)).add(id);
    }
    const zeros = [...z.values()].filter((s) => s.size > 1).map((s) => [...s].sort());
    const cases = [...c.values()].filter((s) => s.size > 1).map((s) => [...s].sort());
    return { zeros, cases };
  }
  function guessHeaderRow(rows) {
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const r = rows[i] || [];
      const filled = r.filter((c) => c != null && String(c).trim() !== '');
      const texts = filled.filter((c) => typeof c === 'string' && isNaN(+c));
      if (filled.length >= 2 && texts.length >= Math.ceil(filled.length * 0.6)) return i;
    }
    return 0;
  }
  const GUESS = {
    mrn: [/(^|[^a-z])mrn([^a-z]|$)/i, /medical record|clinic.?(no|number)|record.?number/i, /patient.?id|\bpid\b|study.?id|\bid\b/i],
    lab: [/lab.?name|test.?name|component|analyte|result.?name|order.?name/i, /\btest\b|\blab\b|description/i],
    value: [/result.?value|\bvalue\b/i, /\bresult\b|numeric/i],
    unit: [/\bunits?\b|\buom\b/i],
    range: [/range|normal|reference|\bref\b/i],
    date: [/result.?date|collect|specimen.?date|draw|lab.?date/i, /\bdate\b|time/i],
    adate: [/date/i, /start|scan|index|time|\bon\b/i],
    dob: [/birth|\bdob\b/i],
    age: [/\bage\b/i],
    sex: [/\bsex\b|gender/i],
    kid: [/study.?id|subject|\bid\b/i],
    kshift: [/shift/i],
    alabel: [/label|drug|medication|scan|sequence|modality|accession|event|type|description|anticoag/i],
  };
  const NOT = { value: /range|normal|unit|date|name/i, alabel: /date|time|mrn/i, lab: /date|value|unit/i, age: /date|birth/i, kid: /mrn|shift/i, mrn: /study/i };
  function guessColumns(headers, keys) {
    const out = {};
    const used = new Set();
    for (const k of keys) {
      out[k] = -1;
      for (const re of GUESS[k]) {
        const i = headers.findIndex((h, i) => !used.has(i) && re.test(String(h || '')) && !(NOT[k] && NOT[k].test(String(h || ''))));
        if (i >= 0) { out[k] = i; used.add(i); break; }
      }
    }
    return out;
  }
  function median(a) { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }

  /* ---------- free-text scrubber for de-identified output ---------- */
  // De-identifier fix I5 (Dec 2026): also catches titles (Mr, Mrs, Ms, Miss, Mx), "Patient/Name: First Last", ages 90 and over,
  // street addresses, written dates ("January 3", "3 Jan 2024") and number dates. Opt-in keepUnits keeps numbers followed by a
  // clinical unit (15.25 mL, 7 mm) and blood pressures (BP 120/80, 120/80 mmHg); off by default. Labs exports call it without options.
  const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
  const UNIT_RE = /^\s*(?:mg|mcg|µg|ug|g|kg|ml|mL|l|dl|mmol|umol|µmol|meq|iu|units?|u|mm|cm|m|mmhg|bpm|%|cc|hrs?|hours?|days?|min|minutes?|weeks?|months?)\b/i;
  function scrubText(s, opts) {
    if (s == null) return s;
    const keep = !!(opts && opts.keepUnits);
    let out = String(s)
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
      .replace(/\b(?:[Dd][Rr]|[Dd]octor|DOCTOR|[Nn]urse|NURSE|[Rr][Nn]|[Mm][Dd]|[Nn][Pp]|[Pp][Aa]|[Mm][Rr][Ss]?|Ms|ms|[Mm]iss|M[Xx])\.?\s+[A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?/g, '[name]')
      .replace(/\b([Pp]atient|PATIENT|[Pp]t\.?|[Nn]ame|NAME|[Ss]on|[Dd]aughter|[Ww]ife|[Hh]usband|[Mm]other|[Ff]ather|[Ss]pouse)(\s*[:,]?\s+)([A-Z][a-z'-]+\s+[A-Z][a-zA-Z'-]+)/g, '$1$2[name]')
      .replace(new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`, 'gi'), '[date]')
      .replace(new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\.?(?:,?\\s+\\d{4})?\\b`, 'gi'), '[date]')
      .replace(/\b\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, '[date]')
      .replace(/\b\d{1,6}\s+(?:[A-Z][a-z]+\s+){1,3}(?:[Ss]treet|St|[Aa]venue|Ave|[Rr]oad|Rd|[Bb]oulevard|Blvd|[Dd]rive|Dr|[Ll]ane|Ln|[Cc]ourt|Ct|[Ww]ay|[Pp]lace|Pl|[Hh]ighway|Hwy|[Pp]arkway|Pkwy|[Tt]errace|[Cc]ircle|Cir)\b\.?/g, '[address]')
      .replace(/\b(ag(?:e|ed)\s*:?\s+)(?:9\d|1[0-4]\d)\b/gi, '$1[over 89]')
      .replace(/\b(?:9\d|1[0-4]\d)\s*-?\s*(?:y\/?o\b|yo\b|years?[\s-]+old|year-old|yrs?[\s-]+old)/gi, '[age over 89]')
      .replace(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b|\b\d{3}[\s.-]\d{4}\b/g, '[number]');
    out = out.replace(/\d[\d\s/.-]{2,}\d/g, (m, at, all) => {
      if (m.replace(/\D/g, '').length < 4) return m;
      if (keep) {
        const after = all.slice(at + m.length), before = all.slice(Math.max(0, at - 6), at);
        if (/^\d{2,3}\/\d{2,3}$/.test(m.trim()) && (/\b(bp|b\/p)\s*:?\s*$/i.test(before) || /^\s*mm\s*hg/i.test(after))) return m;
        if (/^\d+(\.\d+)?$/.test(m.trim()) && UNIT_RE.test(after)) return m;
      }
      return '[number]';
    });
    return out;
  }

  /* ---------- eGFR, CKD-EPI 2021 creatinine equation (no race term) ---------- */
  function egfr2021(scr, age, sex) {
    if (!(scr > 0) || !(age >= 18) || (sex !== 'F' && sex !== 'M')) return null;
    const f = sex === 'F';
    const k = f ? 0.7 : 0.9, a = f ? -0.241 : -0.302;
    const r = scr / k;
    return 142 * Math.min(r, 1) ** a * Math.max(r, 1) ** -1.2 * 0.9938 ** age * (f ? 1.012 : 1);
  }
  function parseSex(v) {
    const s = String(v ?? '').trim().toLowerCase();
    if (/^(f|female|woman|w)$/.test(s)) return 'F';
    if (/^(m|male|man)$/.test(s)) return 'M';
    return '';
  }

  // "90 days before to 90 days after", "up to 90 days before (and the day itself)", "the anchor day only"
  function winText(w, word) {
    const W = word || 'anchor date';
    const dys = (n) => `${n} day${n === 1 ? '' : 's'}`;
    if (!w.before && !w.after) return `the day of the ${W} only`;
    if (!w.after) return `from ${dys(w.before)} before the ${W} up to the ${W} itself`;
    if (!w.before) return `from the ${W} itself up to ${dys(w.after)} after`;
    return `from ${dys(w.before)} before to ${dys(w.after)} after the ${W}`;
  }
  const PICK_TEXT = { nearest: 'nearest to the anchor', first: 'first in the window', last: 'last in the window', mean: 'mean of values in the window', median: 'median of values in the window', min: 'lowest in the window', max: 'highest in the window', all: 'every value in the window' };
  const EGFR_NAME = 'eGFR (calculated)';


  /* ---------- window tester: missing data at any window, from one run ----------
     For every anchor date and lab, run() records how far away the nearest usable
     result is on each side (stats[lab].dist). A cell is filled for a window
     (b days before, a days after) when nearest-before <= b or nearest-after <= a,
     so one run answers every window. Counts are kept as 2D suffix sums. */
  function windowTester(res, opts) {
    const o = opts || {};
    const G = Math.max(1, Math.min(730, Math.round(+o.maxDays || 365)));
    const N = G + 2; // index G+1 means "not reached within G days"
    const labs = (o.labs || res.labs).filter((l) => res.stats[l]);
    const per = {};
    for (const lab of labs) {
      const dist = res.stats[lab].dist;
      const S = new Int32Array((N + 1) * (N + 1));
      let none = 0;
      const ix = (v) => (v == null ? G + 1 : Math.min(G + 1, Math.max(0, Math.ceil(v - 1e-9))));
      for (const d of dist) { if (d.b == null && d.a == null) none++; S[ix(d.b) * (N + 1) + ix(d.a)]++; }
      for (let i = N - 1; i >= 0; i--) for (let j = N - 1; j >= 0; j--) S[i * (N + 1) + j] += S[(i + 1) * (N + 1) + j] + S[i * (N + 1) + j + 1] - S[(i + 1) * (N + 1) + j + 1];
      per[lab] = { S, total: dist.length, none };
    }
    const cl = (v) => Math.max(0, Math.min(G, Math.round(+v || 0)));
    const miss = (lab, b, a) => { const p = per[lab]; return p.S[(cl(b) + 1) * (N + 1) + cl(a) + 1]; };
    const pct = (n, t) => (t ? (n / t) * 100 : 0);
    function at(b, a, which) {
      const L = which || labs;
      let na = 0, tot = 0;
      const byLab = {};
      for (const lab of L) { const m = miss(lab, b, a), t = per[lab].total; byLab[lab] = { na: m, total: t, pct: pct(m, t) }; na += m; tot += t; }
      return { before: cl(b), after: cl(a), na, total: tot, pct: pct(na, tot), byLab };
    }
    // limits: { overall: number|null, labs: { name: max% }, use: [names counted] }
    function passes(r, lim) {
      if (lim.overall != null && r.pct > lim.overall + 1e-9) return false;
      for (const [lab, mx] of Object.entries(lim.labs || {})) if (mx != null && r.byLab[lab] && r.byLab[lab].pct > mx + 1e-9) return false;
      return true;
    }
    function find(shape, lim, fixed) {
      const use = lim.use && lim.use.length ? lim.use : labs;
      const L = [...new Set([...use, ...Object.keys(lim.labs || {}).filter((l) => per[l])])];
      const ev = (b, a) => { const r = at(b, a, L); const u = at(b, a, use); r.pct = u.pct; r.na = u.na; r.total = u.total; return r; };
      let best = null;
      if (shape === 'equal') { for (let n = 0; n <= G; n++) { const r = ev(n, n); if (passes(r, lim)) { best = r; break; } } }
      else if (shape === 'fixB') { for (let n = 0; n <= G; n++) { const r = ev(fixed, n); if (passes(r, lim)) { best = r; break; } } }
      else if (shape === 'fixA') { for (let n = 0; n <= G; n++) { const r = ev(n, fixed); if (passes(r, lim)) { best = r; break; } } }
      else {
        // both sides free: the shortest total window that passes; ties go to the more even one, then less missing
        for (let w = 0; w <= 2 * G && !best; w++) {
          const cands = [];
          for (let b = Math.max(0, w - G); b <= Math.min(G, w); b++) { const r = ev(b, w - b); if (passes(r, lim)) cands.push(r); }
          if (cands.length) best = cands.sort((x, y) => Math.abs(x.before - x.after) - Math.abs(y.before - y.after) || x.pct - y.pct || y.before - x.before)[0];
        }
      }
      const widest = shape === 'fixB' ? ev(fixed, G) : shape === 'fixA' ? ev(G, fixed) : ev(G, G);
      // what stops it: limits still broken at the widest window
      const blockers = [];
      if (!best) {
        if (lim.overall != null && widest.pct > lim.overall + 1e-9) blockers.push({ lab: null, pct: widest.pct, max: lim.overall });
        for (const [lab, mx] of Object.entries(lim.labs || {})) if (mx != null && widest.byLab[lab] && widest.byLab[lab].pct > mx + 1e-9) blockers.push({ lab, pct: widest.byLab[lab].pct, max: mx, none: pct(per[lab].none, per[lab].total) });
      }
      // labs that weigh most on the overall figure at the widest window
      const heavy = use.map((l) => ({ lab: l, pct: widest.byLab[l].pct, none: pct(per[l].none, per[l].total) })).sort((x, y) => y.pct - x.pct);
      return { best, widest, blockers, heavy, use };
    }
    return { G, labs, per, at, find, floor: (lab) => pct(per[lab].none, per[lab].total) };
  }

  /* ---------- the run ---------- */
  function run(cfg) {
    const log = [];
    const L = (msg) => log.push(msg);
    const rows = cfg.labRows;
    const h = cfg.labHeader;
    const M = cfg.labMap; // {mrn, lab, value, unit, range, date}
    const get = (r, k) => (M[k] >= 0 ? r[M[k]] : null);
    const rules = cfg.rules || {};
    const plaus = cfg.plausibility !== false;
    const dOrder = cfg.dateOrder || 'auto';
    // Second pass (Dec 2026, H1): with the date setting on "work it out", each date column gets ONE day/month order.
    // It comes from the values when they settle it (a first number over 12 means day first), or from the user's saved
    // answer (cfg.dateOrders, keyed "labs:<column>", "anchor:<column>" or "demo:<column>"). A column that could be
    // read either way, with no answer, stops the run with a question (error.dateAsk) instead of guessing cell by cell.
    const dAns = cfg.dateOrders || {};
    const dNotes = [], dAsk = [], dUsed = {};
    const isoAs = (v, o) => { const ms = parseDate(v, o); return ms == null ? '' : fmtDate(ms); };
    const planCol = (key, name, values) => {
      if (dOrder !== 'auto') return dOrder;
      const ev = detectDateOrder(values);
      const ans = dAns[key] === 'dmy' || dAns[key] === 'mdy' ? dAns[key] : null;
      const word = (o) => (o === 'dmy' ? 'day first' : 'month first');
      let o = null, how = '';
      if (ans && (ev.dmy || ev.mdy || ev.strict)) { o = ans; how = 'your answer for this column'; }
      else if (ev.dmy && !ev.mdy) { o = 'dmy'; how = 'found from the values'; }
      else if (ev.mdy && !ev.dmy) { o = 'mdy'; how = 'found from the values'; }
      else if (!ev.dmy && !ev.mdy && !ev.strict) return 'mdy'; // no text date where the order changes anything
      if (!o) {
        const ex = ev.example || values.find((v) => typeof v === 'string' && /^\s*\d{1,2}[-\/.]\d{1,2}[-\/.]\d{2,4}/.test(v)) || '';
        const exs = String(ex).trim();
        dAsk.push({ key, name, example: exs, dmy: isoAs(exs, 'dmy'), mdy: isoAs(exs, 'mdy'), mixed: !!(ev.dmy && ev.mdy) });
        return null;
      }
      dUsed[key] = o;
      if (ev.strict || ev.dmy || ev.mdy) dNotes.push(`Text dates in "${name}"${ev.example ? ` (like ${ev.example})` : ''} were read ${word(o)} (${how}).${ev.dmy && ev.mdy ? ` ${o === 'dmy' ? ev.mdy : ev.dmy} dates in this column do not fit that order and were left unreadable.` : ''}`);
      return o;
    };
    const colVals = (rs, hdr, j) => { const out = []; if (j == null || j < 0) return out; for (let i = hdr + 1; i < rs.length; i++) { const v = (rs[i] || [])[j]; if (typeof v === 'string') out.push(v); } return out; };
    const hName = (rs, hdr, j, def) => { const x = (rs[hdr] || [])[j]; return x == null || String(x).trim() === '' ? def : String(x).trim(); };
    const oLab = cfg.labMap && cfg.labMap.date >= 0 ? planCol(`labs:${hName(rows, h, cfg.labMap.date, 'Result date')}`, hName(rows, h, cfg.labMap.date, 'Result date'), colVals(rows, h, cfg.labMap.date)) : dOrder;
    let oDemo = dOrder;
    if (cfg.egfr && cfg.demo && cfg.demo.map && cfg.demo.map.dob >= 0) { const D = cfg.demo; const nm = hName(D.rows, D.header, D.map.dob, 'Date of birth'); oDemo = planCol(`demo:${nm}`, nm, colVals(D.rows, D.header, D.map.dob)); }
    const oAnchor = new Map();
    if ((cfg.anchorMode || 'none') === 'sheet' && cfg.anchorMap && cfg.anchorRows) {
      for (const dc of cfg.anchorMap.dates || [{ col: cfg.anchorMap.date }]) {
        if (dc.col == null || dc.col < 0 || oAnchor.has(dc.col)) continue;
        const nm = hName(cfg.anchorRows, cfg.anchorHeader, dc.col, dc.name || 'Anchor date');
        oAnchor.set(dc.col, planCol(`anchor:${nm}`, nm, colVals(cfg.anchorRows, cfg.anchorHeader, dc.col)));
      }
    }
    if (dAsk.length) {
      const e = new Error(`Day/month order needed: ${dAsk.map((a) => `"${a.name}" (for example ${a.example})`).join(', ')} could be read either way. Choose day first or month first for ${dAsk.length > 1 ? 'these columns' : 'this column'}; your answer is kept with the setup.`);
      e.dateAsk = dAsk;
      throw e;
    }
    const cens = cfg.censored === 'exclude' ? 'exclude' : cfg.censored === 'half' ? 'half' : 'keep';
    const limitsOf = (a) => { const rr = rules[a.id] || {}; return { lo: rr.min ?? a.min, hi: rr.max ?? a.max }; };
    // a range typed for one lab wins over the default for its type; for a lab with no known type it is the only range
    const num0 = (x) => (x == null || x === '' || !isFinite(+x) ? null : +x);
    const rangeOf = (lc, a) => {
      const d = a ? limitsOf(a) : { lo: null, hi: null }; const lo = num0(lc.min), hi = num0(lc.max);
      const rr = a ? rules[a.id] || {} : {};
      const edited = a && (rr.min != null || rr.max != null);
      const src = lo != null || hi != null ? 'limit you typed for this lab' : edited ? 'default limit you edited' : a ? a.src || 'built-in limit' : '';
      return { lo: lo ?? d.lo, hi: hi ?? d.hi, own: lo != null || hi != null, src };
    };
    // unit resolutions: per lab in cfg.labs[name].unitFix ({ "<unit as typed, '' for blank>": { unit, reason } }) or a list in
    // cfg.unitFix ([{ lab, from, unit, reason }], lab = name in the export or in the output, case ignored; from '' = blank)
    const fixList = Array.isArray(cfg.unitFix) ? cfg.unitFix : [];
    const fixFor = (labOrig, labName, rawU) => {
      const lc0 = cfg.labs && cfg.labs[labOrig];
      const own = lc0 && lc0.unitFix ? lc0.unitFix : null;
      const k = unitKey(rawU);
      if (own) for (const [from, f] of Object.entries(own)) if (unitKey(from) === k && f) return f;
      const L = (x) => String(x ?? '').trim().toLowerCase();
      for (const f of fixList) if (f && (L(f.lab) === L(labOrig) || L(f.lab) === L(labName)) && unitKey(f.from ?? '') === k) return f;
      return null;
    };
    // Unit review (Dec 2026): the researcher's choice for each unit of each lab, made before cleaning.
    // cfg.unitChoices = { "<lab name in the output, or in the export>": { units: { "<group key>": "default" | "convert" | "exclude" }, defaultUnit } }
    // Group keys come from unitGroup(): the standard unit ("g/dL"), "~" + the typed spelling for a unit TAL does not know, '' for blank.
    // With cfg.unitReview on (the Labs page), a unit with no choice is left out; the page does not run until every unit has one.
    // A choice wins over a unit resolution (unitFix) and over TAL's own reading of the unit.
    const ucIn = cfg.unitChoices && typeof cfg.unitChoices === 'object' ? cfg.unitChoices : {};
    const ucLow = new Map(Object.entries(ucIn).map(([k, v]) => [String(k).trim().toLowerCase(), v]));
    const ucFor = (labName, labOrig) => ucLow.get(String(labName).trim().toLowerCase()) || ucLow.get(String(labOrig).trim().toLowerCase()) || null;
    const unitReview = !!cfg.unitReview;
    const ucUsed = new Map(); // "lab|key" -> summary row for the Unit choices sheet
    // restorations of values left out by a plausibility limit: [{ row, reason }] by source row number
    const restoreOf = new Map();
    for (const x of Array.isArray(cfg.restore) ? cfg.restore : []) if (x && x.row != null && String(x.row).trim() !== '') restoreOf.set(String(x.row).trim(), x);
    const censAgg = cfg.censAgg === 'asset' ? 'asset' : 'block';
    const recs = [];
    const rangeUsed = {};
    let blank = 0, blankVal = 0;
    const blankValBy = {};
    const droppedLabs = {};
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      if (!r.some((c) => c != null && String(c).trim() !== '')) { blank++; continue; }
      // the project owner, Dec 18 2026: a row with a blank result value is removed first, before the lab name step, units, conversion and
      // plausibility limits. It is counted (per lab name) but never reaches any other step or sheet.
      if (M.value >= 0) { const v0 = get(r, 'value'); if (v0 == null || String(v0).trim() === '') { blankVal++; const ln = M.lab >= 0 ? String(get(r, 'lab') ?? '').trim() : (cfg.singleLabName || 'Lab'); blankValBy[ln] = (blankValBy[ln] || 0) + 1; continue; } }
      const labOrig = M.lab >= 0 ? String(get(r, 'lab') ?? '').trim() : (cfg.singleLabName || 'Lab');
      const lc = (cfg.labs && cfg.labs[labOrig]) || { include: true, analyte: detectAnalyte(labOrig), out: '' };
      if (!lc.include) { droppedLabs[labOrig] = (droppedLabs[labOrig] || 0) + 1; continue; }
      const a = lc.analyte ? ANALYTE_BY_ID[lc.analyte] : null;
      const rec = {
        row: i + 1 + (cfg.labRowOffset || 0), mrn: normMrn(get(r, 'mrn')), rawMrn: get(r, 'mrn'), idNote: idNoteOf(get(r, 'mrn')), review: [], unitStatus: '', factor: '', labOrig, lab: lc.out || (a ? a.name : labOrig) || '(no name)', analyte: a ? a.id : '',
        rawValue: get(r, 'value'), rawUnit: get(r, 'unit'), rawRange: get(r, 'range'), rawDate: get(r, 'date'), kind: '',
        date: parseDate(get(r, 'date'), oLab), num: null, qual: '', unit: '', refLow: null, refHigh: null, refBad: false, abn: '', flags: [], notes: [], excluded: '',
      };
      const ex = (why) => { if (!rec.excluded) rec.excluded = why; };
      if (!rec.mrn) { rec.flags.push('missing MRN'); ex('missing MRN'); }
      if (rec.date == null) { rec.flags.push(rec.rawDate == null || rec.rawDate === '' ? 'missing date' : 'unreadable date'); ex('no usable date'); }
      const pv = parseValue(rec.rawValue);
      rec.kind = pv.kind;
      if (pv.kind === 'blank') { rec.flags.push('blank value'); ex('blank value'); }
      else if (pv.kind === 'text') { rec.flags.push('text result: ' + String(pv.text).slice(0, 40)); ex('non-numeric'); }
      else {
        rec.num = pv.num; rec.qual = pv.qual;
        if (pv.kind === 'censored') {
          rec.flags.push(`censored (${pv.qual}${pv.num})`);
          if (cens === 'exclude') ex('censored value');
        }
      }
      // units (Labs second pass, fix B): every row gets a unit status. Missing, unrecognised and not-convertible units are excluded
      // from quantitative analysis unless the investigator resolved that unit for that lab, with a reason.
      const rawU = rec.rawUnit == null ? '' : String(rec.rawUnit).trim();
      let ru = resolveUnit(rec.rawUnit, a);
      const ucL = ucFor(rec.lab, labOrig);
      let choice = null;
      if (ucL || unitReview) {
        const tgt0 = a ? a.unit : String((ucL && ucL.defaultUnit) || '').trim();
        const g = unitGroup(rec.rawUnit, a, tgt0);
        const act = ucL && ucL.units ? ucL.units[g.key] : undefined;
        const target = tgt0 || g.unit;
        choice = { g, act: act || '', target };
        if (act === 'exclude') ru = { unit: g.unit, how: 'chosen-exclude' };
        else if (act === 'default') ru = { unit: a ? a.unit : normUnit(target), how: 'chosen-default' };
        else if (act === 'convert') ru = g.convert ? { unit: g.convert.unit, how: 'chosen-convert' } : { unit: g.unit, how: 'chosen-noconv' };
        else if (unitReview) ru = { unit: g.unit, how: 'chosen-none' };
        else choice = null; // a list of choices that does not mention this unit: TAL reads the unit as before
        if (choice) {
          const k = rec.lab + '|' + g.key;
          const sm = ucUsed.get(k) || ucUsed.set(k, { lab: rec.lab, key: g.key, label: g.label, spellings: {}, rows: 0, action: choice.act, target: a ? a.unit : normUnit(target), convert: g.convert, how: g.how, guess: g.guess }).get(k);
          sm.rows++;
          const sp = rawU || '(blank)';
          sm.spellings[sp] = (sm.spellings[sp] || 0) + 1;
        }
      }
      const fix = choice ? null : fixFor(labOrig, rec.lab, rawU);
      if (fix && ['missing', 'unknown', 'notconv'].includes(ru.how)) {
        if (!fix.reason) rec.flags.push(`unit resolution for ${rawU ? '"' + rawU + '"' : 'a blank unit'} not used: no reason given`);
        else {
          const fu = fix.unit == null ? '' : String(fix.unit).trim();
          const fn = fu && a ? normUnit(fu) : fu;
          if (a && ![a.unit, ...Object.keys(a.conv)].includes(fn)) rec.flags.push(`unit resolution "${fu}" not used: ${a.name} has no conversion from it`);
          else { ru = { unit: fn, how: 'resolved', from: ru.how }; rec.resolved = { from: rawU, unit: fn, reason: fix.reason }; rec.review.push(`unit ${rawU ? '"' + rawU + '"' : '(blank)'} resolved by you as ${fn || 'no unit'}: ${fix.reason}`); }
        }
      }
      const origU = ru.unit;
      let u = ru.unit;
      let factor = null;
      const shownU = rawU ? `"${rawU}"` : '';
      const shownC = rawU ? `"${rawU}"` : '(blank)';
      if (ru.how === 'chosen-exclude') { rec.unitStatus = 'left out by your choice'; rec.flags.push(`unit ${shownC} left out by your choice`); ex('unit left out by your choice'); }
      else if (ru.how === 'chosen-none') { rec.unitStatus = 'no unit choice made'; rec.flags.push(`no choice made for unit ${shownC}`); ex('no unit choice made'); }
      else if (ru.how === 'chosen-noconv') { rec.unitStatus = 'conversion not available'; rec.flags.push(`unit ${shownC}: no conversion with a listed source for ${a ? a.name : 'this lab'}`); ex('conversion not available'); }
      else if (ru.how === 'chosen-default') {
        rec.unitStatus = 'kept as the standard unit by your choice';
        if (choice.g.unit !== ru.unit) { rec.flags.push(`unit ${shownC} kept as ${ru.unit || 'no unit'} by your choice (number not changed)`); rec.review.push(`unit ${shownC} kept as ${ru.unit || 'no unit'} by your choice`); }
      }
      else if (ru.how === 'chosen-convert') { rec.unitStatus = 'converted by your choice'; if (choice.g.guess) { rec.flags.push(`unit ${shownC} read as ${ru.unit} (spelling guess) and converted by your choice`); rec.review.push('unit read from a spelling guess'); } }
      else if (ru.how === 'missing') { rec.unitStatus = 'missing unit'; rec.flags.push(`unit missing${a ? `, not assumed (${a.name} is usually in ${a.unit})` : ''}`); ex('missing unit'); }
      else if (ru.how === 'unknown') { rec.unitStatus = 'unrecognised unit'; rec.flags.push(`unrecognised unit ${shownU}`); ex('unrecognised unit'); }
      else if (ru.how === 'notconv') { rec.unitStatus = 'recognised, not convertible'; rec.flags.push(`unit ${shownU} not convertible for ${a.name} (a known unit with no conversion to ${a.unit})`); ex('unit not convertible'); }
      else if (ru.how === 'nounit') rec.unitStatus = 'no unit needed';
      else if (ru.how === 'as is') rec.unitStatus = 'as written';
      else if (ru.how === 'resolved') rec.unitStatus = 'resolved by you';
      else if (ru.how.startsWith('spelling')) { rec.unitStatus = 'spelling guess'; rec.notes.push(`unit ${shownU} read as ${ru.unit}`); rec.flags.push(`unit ${shownU} read as ${ru.unit} (spelling guess, check it)`); rec.review.push('unit read from a spelling guess'); }
      else rec.unitStatus = ru.how === 'convert' ? 'converted' : 'same unit';
      if (a && ['same', 'convert', 'spelling', 'spelling+convert', 'resolved', 'chosen-convert'].includes(ru.how) && u && u !== a.unit) {
        factor = ru.how === 'chosen-convert' && choice.g.convert ? choice.g.convert.factor : a.conv[u];
        if (rec.num != null) rec.num = tidy(applyConv(factor, rec.num));
        rec.notes.push(`converted ${u} → ${a.unit}`);
        rec.factor = typeof factor === 'function' ? `${u} → ${a.unit} by formula` : `×${tidy(factor)} (${u} → ${a.unit})`;
        if (rec.unitStatus === 'same unit') rec.unitStatus = 'converted';
        if (ru.how === 'chosen-convert' && choice.g.convert) rec.factorSrc = choice.g.convert.src;
        u = a.unit;
      }
      // a lab TAL does not know, converted by your choice to the standard unit you picked (same kind of unit only)
      if (!a && ru.how === 'chosen-convert' && choice.g.convert) {
        factor = choice.g.convert.factor;
        const to = normUnit(choice.target);
        if (rec.num != null) rec.num = tidy(applyConv(factor, rec.num));
        rec.notes.push(`converted ${u} → ${to}`);
        rec.factor = `×${tidy(factor)} (${u} → ${to})`;
        rec.factorSrc = choice.g.convert.src;
        u = to;
      }
      rec.unit = u;
      // values below a detection limit can be set to half the limit
      if (pv.kind === 'censored' && cens === 'half' && /^</.test(rec.qual) && rec.num != null) { rec.num = tidy(rec.num / 2); rec.notes.push('below detection limit, set to half the limit'); }
      // inclusion range
      const R0 = rangeOf(lc, a);
      if (!rangeUsed[rec.lab] && (R0.lo != null || R0.hi != null)) rangeUsed[rec.lab] = { ...R0, unit: a ? a.unit : normUnit(rec.rawUnit) };
      if ((plaus || R0.own) && rec.num != null && !rec.excluded && (R0.lo != null || R0.hi != null)) {
        const { lo, hi } = R0;
        if ((lo != null && rec.num < lo) || (hi != null && rec.num > hi)) {
          let hint = '';
          if (a) {
            const raw = parseValue(rec.rawValue).num;
            for (const [cu, c] of [[a.unit, 1], ...Object.entries(a.conv)]) {
              if (cu === (origU || a.unit)) continue;
              const alt = applyConv(c, raw);
              if ((lo == null || alt >= lo) && (hi == null || alt <= hi)) { hint = `, looks like ${cu}`; break; }
            }
          }
          const inR = (x) => (lo == null || x >= lo) && (hi == null || x <= hi);
          if (!hint) { if (inR(rec.num / 1000)) hint = ', looks 1000 times too high'; else if (inR(rec.num * 1000)) hint = ', looks 1000 times too low'; }
          const rtxt = lo != null && hi != null ? `${lo}–${hi}` : lo != null ? `${lo} or more` : `up to ${hi}`;
          // Labs second pass, fix C: a plausibility limit catches impossible values (typing or unit errors). It is not a reference
          // interval and not a diagnostic cut-off. The row stays in every table, with the rule and its source, and can be restored.
          const ut = rec.unit || u ? ' ' + (a ? a.unit : u) : '';
          rec.plaus = { lo, hi, rule: `${rtxt}${ut}`, src: R0.src };
          let rs = restoreOf.get(String(rec.row));
          // a restoration saved with the lab name and value applies only to that same row (protects against a different file)
          if (rs && ((rs.lab != null && rs.lab !== '' && String(rs.lab) !== labOrig) || (rs.value != null && rs.value !== '' && String(rs.value).trim() !== String(rec.rawValue ?? '').trim()))) { rec.flags.push('a saved restoration for this row number did not match its lab or value, so it was not used'); rs = null; }
          if (rs && String(rs.reason || '').trim()) {
            rec.restored = { reason: String(rs.reason).trim() };
            rec.flags.push(`outside plausibility limit (${rec.num}${ut}; limit ${rtxt}; source: ${R0.src}${hint}); restored by you: ${rec.restored.reason}`);
            rec.review.push(`restored by you after a plausibility limit: ${rec.restored.reason}`);
          } else {
            if (rs) rec.flags.push('restore not used: no reason given');
            rec.flags.push(`outside plausibility limit (${rec.num}${ut}; limit ${rtxt}; source: ${R0.src}${hint})`);
            ex('outside plausibility limit');
          }
        }
      }
      // reference range: also a check that the unit is right
      const rg = parseRange(rec.rawRange);
      if (rg) {
        const cv = (x) => (x == null ? null : factor != null ? tidy(applyConv(factor, x)) : x);
        rec.refLow = cv(rg.low); rec.refHigh = cv(rg.high);
        if (a && !a.unitless) {
          const { lo, hi } = limitsOf(a);
          // a reference range should sit near the usual adult range for this unit (within 4 times); if not, the unit is probably wrong
          const N = a.norm || [lo, hi];
          const side = (l, hh) => (l != null && hh != null && l > 0 ? [(l + hh) / 2, (N[0] + N[1]) / 2] : hh != null ? [hh, N[1]] : [l, N[0]]);
          const fits = (l, hh) => { if (l == null && hh == null) return false; const [m, t] = side(l, hh); return !(t > 0 && m > 0) || (m <= t * 4 && m >= t / 4); };
          if (!fits(rec.refLow, rec.refHigh)) {
            let hint = '';
            for (const [cu, c] of [[a.unit, 1], ...Object.entries(a.conv)]) {
              if (cu === (origU || a.unit)) continue;
              const l2 = rg.low == null ? null : applyConv(c, rg.low), h2 = rg.high == null ? null : applyConv(c, rg.high);
              if (fits(l2, h2)) { hint = `; the range looks like ${cu}`; break; }
            }
            rec.refBad = true; rec.refLow = null; rec.refHigh = null;
            rec.flags.push(`reference range "${String(rec.rawRange).trim()}" does not fit ${origU || a.unit}${hint}`);
          }
        }
        if (rec.num != null && !rec.refBad) {
          if (rec.refLow != null && rec.num < rec.refLow) rec.abn = 'L';
          else if (rec.refHigh != null && rec.num > rec.refHigh) rec.abn = 'H';
        }
      }
      recs.push(rec);
    }
    L(`Read ${rows.length - h - 1} data rows from the lab sheet; ${blank} empty rows skipped.`);
    if (blankVal) L(`${blankVal} row${blankVal === 1 ? '' : 's'} with a blank result value ${blankVal === 1 ? 'was' : 'were'} removed first, before the lab name step, units and plausibility limits.`);
    if (dOrder !== 'auto') L(`Text dates like 03/04/2024 read as ${dOrder === 'dmy' ? 'day/month (3 April)' : 'month/day (March 4)'}.`);
    for (const n of dNotes) L(n);
    for (const [k, n] of Object.entries(droppedLabs)) L(`Left out ${n} rows of "${k}" (${cfg.nameReview ? 'lab name left out by your choice' : 'not selected'}).`);
    const ACT_WORD = { default: 'kept as the standard unit', convert: 'converted', exclude: 'left out', '': 'no choice made' };
    const unitChoices = [...ucUsed.values()].map((c) => ({
      lab: c.lab, key: c.key, unit: c.label, spellings: Object.entries(c.spellings).sort((x, y) => y[1] - x[1]).map(([sp, n]) => ({ text: sp, rows: n })), rows: c.rows,
      action: c.action, actionText: c.action === 'convert' && !c.convert ? 'left out (no conversion with a listed source)' : ACT_WORD[c.action] || c.action,
      readAs: c.action === 'exclude' || !c.action ? '' : c.action === 'convert' && c.convert ? c.convert.unit : c.target,
      to: c.target, factor: c.action === 'convert' && c.convert ? c.convert.text : '', source: c.action === 'convert' && c.convert ? c.convert.src : '', guess: c.guess,
    })).sort((x, y) => (x.lab < y.lab ? -1 : x.lab > y.lab ? 1 : y.rows - x.rows));
    for (const c of unitChoices) L(`Unit choice, ${c.lab}: ${c.unit === '(no unit)' ? 'no unit' : '"' + c.unit + '"'} (${c.rows} rows) ${c.actionText}${c.action === 'convert' && c.factor ? ` to ${c.to}, ${c.factor}; source: ${c.source}` : c.action === 'default' ? ` (${c.to || 'no unit'}, number not changed)` : ''}.`);

    // patient IDs (Labs second pass, fix A): kept as text exactly as written; no zero stripping, no rounding, no case change
    const looseId = (id) => (/^\d+$/.test(id) ? id.replace(/^0+(?=\d)/, '') : String(id).toLowerCase());
    const labIdSet = new Set(recs.map((r) => r.mrn).filter(Boolean));
    const clash = idClashes([...labIdSet]);
    const idAttn = [];
    const clashOf = new Map();
    for (const g of clash.zeros) { idAttn.push({ ids: g, why: 'same apart from leading zeros; kept as different patients' }); for (const id of g) clashOf.set(id, 'another patient ID differs only by leading zeros (' + g.join(', ') + '); kept apart'); }
    for (const g of clash.cases) { idAttn.push({ ids: g, why: 'same apart from upper and lower case; kept as different patients' }); for (const id of g) clashOf.set(id, 'another patient ID differs only by letter case (' + g.join(', ') + '); kept apart'); }
    const numIds = [...new Set(recs.filter((r) => typeof r.rawMrn === 'number' && r.mrn).map((r) => r.mrn))].sort();
    if (numIds.length) idAttn.push({ ids: numIds.slice(0, 50), count: numIds.length, why: 'stored as numbers in the file, so any leading zeros were lost before TAL read them' });
    const spIds = [...new Set(recs.filter((r) => /spaces/.test(r.idNote || '')).map((r) => r.mrn))];
    L('Patient IDs were kept as text exactly as written: spaces at the ends removed, a trailing ".0" on an all-digit ID dropped, leading zeros and letter case kept, never rounded.');
    if (numIds.length) L(`${numIds.length} patient IDs were stored as numbers in the lab file; any leading zeros they had were lost in the export. Check the export if your IDs have leading zeros.`);
    if (spIds.length) L(`${spIds.length} patient IDs had spaces at the start or end; the spaces were removed.`);
    if (clash.zeros.length) L(`${clash.zeros.length} groups of patient IDs differ only by leading zeros (for example ${clash.zeros[0].join(' and ')}); they were kept as different patients and marked for review.`);
    if (clash.cases.length) L(`${clash.cases.length} groups of patient IDs differ only by letter case (for example ${clash.cases[0].join(' and ')}); they were kept as different patients and marked for review.`);
    // IDs in another sheet that would match a lab ID only after removing zeros or changing case are reported, never matched
    const crossCheck = (ids, sheet) => {
      const byLoose = new Map();
      for (const id of labIdSet) { const k = looseId(id); (byLoose.get(k) || byLoose.set(k, []).get(k)).push(id); }
      const near = [];
      for (const id of new Set(ids)) if (id && !labIdSet.has(id) && byLoose.has(looseId(id))) near.push([id, ...byLoose.get(looseId(id))]);
      const nearLab = new Set(near.flatMap((g) => g.slice(1)));
      for (const r of recs) if (nearLab.has(r.mrn)) { r.idAttn = true; if (!r.flags.some((f) => /only after removing leading zeros/.test(f))) r.flags.push(`an ID in the ${sheet} matches this ID only after removing leading zeros or changing case; not matched`); }
      if (near.length) {
        idAttn.push({ ids: near.slice(0, 50).map((g) => g.join(' ~ ')), count: near.length, why: `ID in the ${sheet} matches a lab ID only after removing leading zeros or changing case; not matched` });
        L(`${near.length} IDs in the ${sheet} match a lab-file ID only after removing leading zeros or changing case (for example ${near[0].join(' and ')}); they were not matched. Check how each file stores IDs.`);
      }
    };

    // units for labs with no known analyte: keep the most common unit
    const groupBy = (list, keyf) => { const m = new Map(); for (const r of list) { const k = keyf(r); (m.get(k) || m.set(k, []).get(k)).push(r); } return m; };
    const byLab0 = groupBy(recs, (r) => r.lab);
    const labUnit = {};
    for (const [lab, list] of byLab0) {
      const counts = {};
      for (const r of list) if (!r.excluded) counts[r.unit] = (counts[r.unit] || 0) + 1;
      const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
      labUnit[lab] = top ? top[0] : '';
      if (Object.keys(counts).length > 1) {
        for (const r of list) if (!r.excluded && r.unit !== labUnit[lab]) { r.flags.push(`mixed units: "${r.unit || 'none'}" vs main unit "${labUnit[lab] || 'none'}"`); r.excluded = 'unit mismatch'; }
        L(`${lab}: more than one unit after conversion; kept "${labUnit[lab] || 'none'}" and left out the others.`);
      }
    }

    // Duplicates. With an anchor date, nothing is removed here: a repeat may be the value nearest the anchor,
    // so repeats are only marked, and matching picks one value per anchor and lab. With cleaning only, the
    // duplicate tool runs here if it is turned on.
    const mode0 = cfg.anchorMode || 'none';
    const conflict = ['blank', 'mean', 'max', 'min'].includes(cfg.conflict) ? cfg.conflict : 'first';
    const near2 = (x, y) => x.qual === y.qual && Math.abs(x.num - y.num) <= 1e-9 * Math.max(1, Math.abs(x.num), Math.abs(y.num));
    let nCopy = 0, nSameTime = 0, nDay = 0, nDayBlock = 0;
    for (const list of groupBy(recs.filter((r) => !r.excluded && r.date != null), (r) => [r.mrn, r.lab, r.date].join('|')).values()) {
      if (list.length < 2) continue;
      const kept = [];
      for (const r of list) {
        const twin = kept.find((k) => near2(k, r));
        if (twin) { r.copyOf = twin; nCopy++; r.flags.push(`same result as row ${twin.row}${normUnit(twin.rawUnit) !== normUnit(r.rawUnit) ? ' in another unit' : ''}`); }
        else kept.push(r);
      }
      if (kept.length > 1) { nSameTime++; for (const r of kept) { r.sameTime = kept.filter((x) => x !== r); r.flags.push(`same time as ${r.sameTime.map((x) => 'row ' + x.row).join(', ')} with a different value`); } }
    }
    const D0 = cfg.dup || {};
    const dupOn = mode0 === 'none' && D0.exact !== false && cfg.dedupe !== false;
    const dayOn = mode0 === 'none' && !!D0.perDay;
    const dayKeep = D0.keep || 'first';
    if (mode0 !== 'none') {
      if (nCopy || nSameTime) L(`Repeats were kept until matching, so no result near an anchor date was removed early: ${nCopy} rows repeat another row (same patient, lab, time and value, or the same value after converting another unit exactly) and count once; ${nSameTime} times have two different values for one patient and lab.`);
    } else {
      if (dupOn) {
        for (const r of recs) if (r.copyOf && !r.excluded) r.excluded = 'duplicate';
        L(`Duplicate tool: removed ${nCopy} exact repeats (same patient, lab, time and value; a result in two units only when the numbers match exactly after conversion).`);
      } else L('Duplicate tool: exact repeats were kept.');
      if (nSameTime) L(`${nSameTime} times have two different values for one patient and lab; both were kept and flagged.`);
      if (dayOn) {
        const dayStart0 = (ms) => Math.floor(ms / DAY) * DAY;
        for (const list of groupBy(recs.filter((r) => !r.excluded && r.date != null), (r) => [r.mrn, r.lab, dayStart0(r.date)].join('|')).values()) {
          if (list.length < 2) continue;
          list.sort((x, y) => x.date - y.date || String(x.row).localeCompare(String(y.row), undefined, { numeric: true }));
          let keep = list[0];
          if (dayKeep === 'last') keep = list[list.length - 1];
          else if (dayKeep === 'max') keep = list.reduce((m, x) => (x.num > m.num ? x : m));
          else if (dayKeep === 'min') keep = list.reduce((m, x) => (x.num < m.num ? x : m));
          if (dayKeep === 'mean' && censAgg === 'block' && list.some((x) => x.qual)) {
            // Labs second pass, fix D: a mean with a "<" or ">" value is not computed unless a substitution method was chosen
            for (const r of list) { r.flags.push(`daily mean not computed: ${list.filter((x) => x.qual).length} censored value(s) that day; all ${list.length} results kept`); r.review.push('daily mean not computed because of censored values'); }
            nDayBlock++;
            continue;
          }
          if (dayKeep === 'mean') { const v = list.reduce((t, x) => t + x.num, 0) / list.length; keep.dayMean = tidy(v); keep.notes.push(`mean of ${list.length} results that day (${list.map((x) => x.num).join(', ')})${list.some((x) => x.qual) ? '; censored values counted at the reported limit' + (cens === 'half' ? ' ("<" values at half the limit)' : '') : ''}`); keep.num = tidy(v); if (list.some((x) => x.qual)) { keep.qual = 'mean includes < or >'; keep.review.push('daily mean used censored values at their limit'); } }
          for (const r of list) if (r !== keep) { r.excluded = 'other result same day'; r.flags.push(`another result the same day was kept (row ${keep.row})`); nDay++; }
        }
        L(`One result per patient, lab and day: kept the ${{ first: 'first', last: 'last', max: 'highest', min: 'lowest', mean: 'mean' }[dayKeep]} and left out ${nDay} other results${dayKeep === 'mean' ? ' (the kept row carries the mean)' : ''}.`);
        if (nDayBlock) L(`${nDayBlock} patient-days had a "<" or ">" value, so no daily mean was computed for them; all their results were kept and marked for review.`);
      }
    }

    // calculated eGFR from creatinine
    let egfrInfo = null;
    if (cfg.egfr && cfg.demo) {
      const D = cfg.demo, DM = D.map;
      const demo = new Map();
      for (let i = D.header + 1; i < D.rows.length; i++) {
        const r = D.rows[i] || [];
        const mrn = normMrn(r[DM.mrn]);
        if (!mrn) continue;
        demo.set(mrn, { dob: DM.dob >= 0 ? parseDate(r[DM.dob], oDemo) : null, age: DM.age >= 0 && r[DM.age] != null && r[DM.age] !== '' ? +r[DM.age] : null, sex: DM.sex >= 0 ? parseSex(r[DM.sex]) : '' });
      }
      crossCheck([...demo.keys()], 'age and sex sheet');
      let made = 0, noDemo = 0, young = 0, noSex = 0;
      const creat = recs.filter((r) => r.analyte === 'creat' && !r.excluded && r.num != null && r.unit === 'mg/dL');
      for (const c of creat) {
        const p = demo.get(c.mrn);
        if (!p) { noDemo++; continue; }
        const age = p.dob != null ? (c.date - p.dob) / (365.2425 * DAY) : p.age;
        if (!p.sex) { noSex++; continue; }
        if (age == null || !(age >= 18)) { young++; continue; }
        const v = egfr2021(c.num, age, p.sex);
        recs.push({ row: `calc from row ${c.row}`, mrn: c.mrn, rawMrn: c.rawMrn, idNote: c.idNote, review: [...c.review], unitStatus: 'calculated', factor: '', calc: true, labOrig: EGFR_NAME, lab: EGFR_NAME, analyte: 'egfr', rawValue: null, rawUnit: '', rawRange: '', rawDate: c.rawDate, kind: 'num', date: c.date, num: round(v, 1), qual: c.qual.startsWith('<') ? '>' : c.qual.startsWith('>') ? '<' : '', unit: 'mL/min/1.73m²', refLow: null, refHigh: null, abn: '', flags: [], notes: [`CKD-EPI 2021 from creatinine ${c.num} mg/dL, age ${Math.floor(age)}, ${p.sex}`], excluded: '' });
        made++;
      }
      labUnit[EGFR_NAME] = 'mL/min/1.73m²';
      egfrInfo = { made, noDemo, young, noSex, from: creat.length };
      L(`Calculated eGFR (CKD-EPI 2021 creatinine equation, no race term) for ${made} of ${creat.length} usable creatinine results${noDemo ? `; ${noDemo} had no row in the age and sex sheet` : ''}${noSex ? `; ${noSex} had no readable sex` : ''}${young ? `; ${young} were under 18 or had no age` : ''}.`);
    }

    // status per row (Labs second pass, UI): Accepted, Needs review, or Excluded from quantitative analysis, with the exact reason
    for (const r of recs) {
      if (clashOf.has(r.mrn) || r.idNote) r.idAttn = true;
      if (r.excluded) { r.status = ST_EX; r.reason = r.excluded; continue; }
      const rv = [...r.review];
      if (r.qual && !/includes/.test(r.qual)) rv.push(`censored value (${r.qual}${r.num}): not an exact number`);
      if (r.sameTime) rv.push('another value for this patient and lab at the same time');
      if (r.refBad) rv.push('reference range does not fit the unit');
      if (clashOf.has(r.mrn)) rv.push(clashOf.get(r.mrn));
      if (clashOf.has(r.mrn) || r.idNote) r.idAttn = true;
      r.status = rv.length ? ST_REV : ST_OK;
      r.reason = rv.length ? rv.join('; ') : r.copyOf ? `repeat of row ${r.copyOf.row}, counted once` : '';
    }
    const byLab = groupBy(recs, (r) => r.lab);
    const noteCounts = {};
    for (const r of recs) for (const n of r.notes) { const k = n.replace(/ from creatinine.*/, ''); noteCounts[k] = (noteCounts[k] || 0) + 1; }
    for (const [k, n] of Object.entries(noteCounts)) if (!/CKD-EPI/.test(k)) L(`Unit conversion: ${n} rows ${k}.`);
    const flagCounts = {};
    for (const r of recs) for (const f of r.flags) { const k = f.replace(/\s*\(.*$|:.*$|".*$| of row.*| as row.*/g, '').trim(); flagCounts[k] = (flagCounts[k] || 0) + 1; }
    const exCounts = {};
    for (const r of recs) if (r.excluded) exCounts[r.excluded] = (exCounts[r.excluded] || 0) + 1;
    for (const [k, n] of Object.entries(exCounts)) L(`Left out: ${n} rows (${k}).`);
    const usedAnalytes = ANALYTES.filter((a) => recs.some((r) => r.analyte === a.id && r.lab !== EGFR_NAME));
    const rtx = (r) => (r.lo != null && r.hi != null ? `${r.lo}–${r.hi}` : r.lo != null ? `${r.lo} or more` : `up to ${r.hi}`) + (r.unit ? ' ' + r.unit : '') + ` (source: ${r.src || 'built-in'})`;
    const ru = Object.entries(rangeUsed).filter(([, r]) => plaus || r.own);
    if (ru.length) L(`Plausibility limits (they catch impossible values such as typing or unit errors; they are not reference intervals and not diagnostic cut-offs)${plaus ? '' : ' (built-in limits turned off, so only limits you typed)'}: ` + ru.map(([l, r]) => `${l} ${rtx(r)}`).join('; ') + '. Values outside them were left out of the analysis but kept in every table, and you can restore any of them with a reason.');
    else L(plaus ? 'No plausibility limit applied: none of the selected labs has a known type or a limit you typed.' : 'Built-in plausibility limits were turned off.');
    const nRest = recs.filter((r) => r.restored).length;
    if (nRest) L(`${nRest} values outside a plausibility limit were restored by you, each with a reason; they are marked for review.`);
    L(`Values like "<5": ${cens === 'exclude' ? 'left out' : cens === 'half' ? '"<" values set to half the limit, ">" values kept as the limit' : 'kept as the number, with the < or > in the Qualifier column; they are not exact numbers'}.`);
    L(censAgg === 'block' ? 'Means and medians that would include a "<" or ">" value were not computed (no substitution method chosen); those cells are blank with the reason.' : `Means and medians include "<" and ">" values by substitution at the reported limit${cens === 'half' ? ' ("<" values at half the limit)' : ''}; this method is named in the output.`);
    const nRes = recs.filter((r) => r.resolved).length;
    if (nRes) L(`${nRes} rows used a unit you resolved by hand (each with a reason); they are marked for review.`);
    const nRefBad = recs.filter((r) => r.refBad).length;
    if (nRefBad) L(`${nRefBad} rows have a reference range that does not fit their unit; their High/Low flag was left blank. Check the unit on those rows.`);

    // anchors
    let anchors = [];
    let nSeveral = 0;
    const multi = cfg.multi || 'first';
    const mode = cfg.anchorMode || 'none';
    if (mode === 'fixed') {
      const mrns = [...new Set(recs.filter((r) => r.mrn).map((r) => r.mrn))];
      anchors = mrns.map((m) => ({ mrn: m, date: cfg.fixedDate, type: '', label: cfg.fixedLabel || 'Fixed date', row: '' }));
      L(`Anchor: one fixed date, ${fmtDate(cfg.fixedDate)}, for all ${mrns.length} patients.`);
    } else if (mode === 'sheet') {
      const AM = cfg.anchorMap;
      const dcols = AM.dates || [{ col: AM.date, name: '' }];
      const multiType = dcols.length > 1;
      let bad = 0, miss = 0;
      for (let i = cfg.anchorHeader + 1; i < cfg.anchorRows.length; i++) {
        const r = cfg.anchorRows[i] || [];
        if (!r.some((c) => c != null && String(c).trim() !== '')) continue;
        const mrn = normMrn(r[AM.mrn]);
        if (!mrn) { miss++; continue; }
        for (const dc of dcols) {
          const raw = r[dc.col];
          if (multiType && (raw == null || String(raw).trim() === '')) continue;
          const d = parseDate(raw, oAnchor.has(dc.col) ? oAnchor.get(dc.col) : dOrder);
          if (d == null) { bad++; continue; }
          anchors.push({ mrn, date: d, type: multiType ? dc.name : '', label: AM.label >= 0 ? String(r[AM.label] ?? '').trim() : '', row: i + 1 + (cfg.anchorRowOffset || 0) });
        }
      }
      L(`Anchor sheet: ${anchors.length} usable dates${multiType ? ` from ${dcols.length} date columns (${dcols.map((d) => d.name).join(', ')})` : ''}${bad ? `; ${bad} unreadable dates skipped` : ''}${miss ? `; ${miss} rows with no MRN skipped` : ''}.`);
      const perPt = new Map();
      for (const a of anchors) { const k = a.mrn + '|' + a.type; perPt.set(k, new Set([...(perPt.get(k) || []), a.date])); }
      nSeveral = new Set([...perPt].filter(([, v]) => v.size > 1).map(([k]) => k.split('|')[0])).size;
      if (multi === 'first' || multi === 'last') {
        const pick = new Map();
        for (const a of anchors) { const k = a.mrn + '|' + a.type; const p = pick.get(k); if (!p || (cfg.multi === 'first' ? a.date < p.date : a.date > p.date)) pick.set(k, a); }
        const before = anchors.length;
        anchors = [...pick.values()];
        L(nSeveral ? `${nSeveral} patients have more than one anchor date; the ${multi === 'first' ? 'earliest' : 'latest'}${multiType ? ' of each kind' : ''} was used, so each patient has one row (${before - anchors.length} other dates not used).` : 'Each patient has one anchor date.');
      } else {
        const k = new Set();
        anchors = anchors.filter((a) => { const key = a.mrn + '|' + a.date + '|' + a.type + '|' + a.label; if (k.has(key)) return false; k.add(key); return true; });
        L(`Patients with several anchor dates: each date gets its own output row (${nSeveral} patients have more than one).`);
      }
      crossCheck(anchors.map((a) => a.mrn), 'anchor sheet');
      const labMrns = new Set(recs.map((r) => r.mrn));
      const noLabs = [...new Set(anchors.filter((a) => !labMrns.has(a.mrn)).map((a) => a.mrn))].length;
      if (noLabs) L(`${noLabs} patients in the anchor sheet have no lab rows at all.`);
      const anchorMrns = new Set(anchors.map((a) => a.mrn));
      const notAnch = [...labMrns].filter((m) => m && !anchorMrns.has(m)).length;
      if (notAnch) L(`${notAnch} patients in the lab sheet have no anchor date and were not matched.`);
    }
    anchors.sort((x, y) => (x.mrn < y.mrn ? -1 : x.mrn > y.mrn ? 1 : x.date - y.date || (x.type < y.type ? -1 : 1)));

    // de-identification
    const allMrns = [...new Set([...recs.map((r) => r.mrn), ...anchors.map((a) => a.mrn)].filter(Boolean))].sort();
    const idOf = {}, shiftOf = {}, isNew = {}, viaZeros = {};
    const D = cfg.deid || {};
    const rnd = cfg.random || Math.random;
    let keyRows = null;
    if (D.on) {
      const prefix = D.prefix ?? 'S';
      const old = new Map();
      for (const k of D.key || []) { const m = normMrn(k.mrn); if (m && k.id) old.set(m, { id: String(k.id).trim(), shift: k.shift == null || k.shift === '' ? null : Math.round(+k.shift) }); }
      // Labs second pass, fix A2: keys saved by older versions stored IDs with leading zeros removed. An exact match comes first;
      // an ID that matches exactly one older key only after removing leading zeros reuses it, and the key says so.
      const nowSet = new Set(allMrns);
      const looseOld = new Map();
      for (const k of old.keys()) if (/^\d+$/.test(k) && !nowSet.has(k)) { const lk = looseId(k); (looseOld.get(lk) || looseOld.set(lk, []).get(lk)).push(k); }
      const claim = new Map();
      for (const m of allMrns) if (!old.has(m) && /^\d+$/.test(m)) { const c = looseOld.get(looseId(m)); if (c && c.length === 1) (claim.get(c[0]) || claim.set(c[0], []).get(c[0])).push(m); }
      for (const [k, ms] of claim) if (ms.length === 1) { old.set(ms[0], old.get(k)); old.delete(k); viaZeros[ms[0]] = k; }
      if (Object.keys(viaZeros).length) L(`${Object.keys(viaZeros).length} IDs matched the earlier key only after removing leading zeros (the earlier key was made by an older version that dropped them); their study IDs were reused and the key marks them.`);
      const fresh = allMrns.filter((m) => !old.has(m));
      for (let i = fresh.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [fresh[i], fresh[j]] = [fresh[j], fresh[i]]; }
      let maxN = 0, w = D.digits || 4;
      for (const o of old.values()) { const mm = o.id.match(/(\d+)$/); if (mm) { maxN = Math.max(maxN, +mm[1]); w = Math.max(w, mm[1].length); } }
      w = Math.max(w, String(maxN + fresh.length).length);
      const taken = new Set([...old.values()].map((o) => o.id));
      let n = maxN;
      for (const m of fresh) { let id; do { n++; id = prefix + String(n).padStart(w, '0'); } while (taken.has(id)); taken.add(id); idOf[m] = id; isNew[m] = true; }
      for (const [m, o] of old) idOf[m] = o.id;
      const newShift = () => { const max = Math.max(1, D.shiftMax || 30); let s; do { s = Math.floor(rnd() * (2 * max + 1)) - max; } while (s === 0); return s; };
      for (const m of new Set([...allMrns, ...old.keys()])) {
        const o = old.get(m);
        shiftOf[m] = D.shift ? (o && o.shift != null && o.shift !== 0 ? o.shift : newShift()) : 0;
      }
      keyRows = [...new Set([...allMrns, ...old.keys()])].map((m) => ({ mrn: m, id: idOf[m], shift: shiftOf[m], status: isNew[m] ? 'new in this run' : viaZeros[m] ? `matched after leading zeros (older key: ${viaZeros[m]})` : allMrns.includes(m) ? 'from earlier key' : 'from earlier key, not in this run' })).sort((a, b) => (a.id < b.id ? -1 : 1));
      L(`De-identified: ${allMrns.length} MRNs replaced with study IDs${old.size ? ` (${allMrns.length - fresh.length} reused from the earlier key, ${fresh.length} new, numbered after the last one)` : ' in random order'}${D.shift ? `; every date moved by a random shift of up to ${D.shiftMax} days per patient (days between dates stay the same)` : ''}. Free text such as comments in result cells, and long numbers in labels, were removed. The key is a separate file.`);
    }
    const pid = (m) => (D.on ? idOf[m] || '' : m);
    const sd = (m, ms) => (ms == null ? null : D.on && D.shift ? ms + (shiftOf[m] || 0) * DAY : ms);

    // matching
    const labs = [...byLab.keys()].sort((a, b) => (a === EGFR_NAME) - (b === EGFR_NAME) || (a < b ? -1 : 1));
    const labAnalyte = {};
    for (const [lab, list] of byLab) labAnalyte[lab] = list.find((r) => r.analyte)?.analyte || '';
    const matched = [];
    const wide = [];
    const defW = { before: +cfg.before || 0, after: +cfg.after || 0 };
    const winOf = (lab) => { const w = (cfg.labWin || {})[lab]; return w && (w.before != null || w.after != null) ? { before: w.before ?? defW.before, after: w.after ?? defW.after } : defW; };
    const cal = cfg.calendar !== false;
    const pickM = cfg.pick || 'nearest';
    const prefer = cfg.prefer || 'before';
    const X = cfg.extra && cfg.extra.on ? { fu: Math.max(1, +cfg.extra.days || 7) } : null;
    const recsBy = groupBy(recs.filter((r) => !r.excluded && !r.copyOf), (r) => r.mrn + '|' + r.lab);
    const allBy = groupBy(recs.filter((r) => r.date != null || r.excluded), (r) => r.mrn + '|' + r.lab);
    const labMrnSet = new Set(recs.map((r) => r.mrn));
    const MISS = ['MRN not in the lab file', 'No result for this lab', 'Result only outside the window', 'Value in the window was removed by cleaning', 'Two different values at the same time', 'Mean or median not computed (censored values)'];
    for (const list of recsBy.values()) list.sort((x, y) => x.date - y.date);
    const stats = {};
    for (const lab of labs) stats[lab] = { anchors: 0, hit: 0, dist: [], miss: Object.fromEntries(MISS.map((k) => [k, 0])), cleanWhy: {} };
    let nConfPick = 0;
    const dayDiff = (rd, ad) => (cal ? Math.round((dayStart(rd) - dayStart(ad)) / DAY) : (rd - ad) / DAY);
    // KDIGO laboratory staging (Labs second pass, fix E). The baseline is a creatinine BEFORE the anchor (never on or after it),
    // within the look-back (cfg.kLook days, or the creatinine window's days before). Follow-up is the anchor day to day N.
    // Stage 1: rise of 0.3 mg/dL or more within 48 hours ending at a follow-up value, or a follow-up value up to day 7 at 1.5 to
    // 1.9 times the baseline; 2: 2.0 to 2.9 times; 3: 3 times or more, or 4.0 mg/dL or more with an acute rise. Urine output not used.
    const kbase = cfg.kbase === 'lowest' ? 'lowest' : 'recent';
    const KRULE = { recent: 'most recent before the anchor', lowest: 'lowest before the anchor' };
    const kdigoOf = (all, W) => {
      const look = cfg.kLook != null && cfg.kLook !== '' && isFinite(+cfg.kLook) ? Math.max(0, +cfg.kLook) : W.before;
      const out = { aki: null, kBase: null, kBaseQual: '', kBaseDay: null, kRule: KRULE[kbase], kLow: null, kLowDay: null, kNote: '' };
      const pre = all.filter((x) => x.d < 0 && -x.d <= look);
      const fu = all.filter((x) => x.d >= 0 && x.d <= X.fu);
      if (pre.length) { const lo = pre.reduce((m, x) => (x.r.num < m.r.num ? x : m)); out.kLow = lo.r.num; out.kLowDay = lo.d; }
      if (!look) { out.kNote = 'no baseline: the look-back before the anchor is 0 days'; return out; }
      if (!pre.length) { out.kNote = `no baseline: no creatinine in the ${look} days before the anchor`; return out; }
      const b = kbase === 'lowest' ? pre.reduce((m, x) => (x.r.num < m.r.num ? x : m)) : pre[pre.length - 1];
      out.kBase = b.r.num; out.kBaseQual = b.r.qual; out.kBaseDay = b.d;
      const notes = [];
      if (pre.length > 1) notes.push(`${pre.length} values before the anchor; used the ${KRULE[kbase]} (lowest was ${out.kLow} on day ${out.kLowDay})`);
      if (b.r.qual) { out.kNote = [`not staged: the baseline is a censored value (${b.r.qual}${b.r.num})`, ...notes].join('; '); return out; }
      const fuOk = fu.filter((x) => !/^</.test(x.r.qual));
      if (fu.length > fuOk.length) notes.push(`${fu.length - fuOk.length} "<" follow-up value(s) not used for rises`);
      if (fuOk.some((x) => /^>/.test(x.r.qual))) notes.push('a ">" follow-up value was counted at its limit, so the true rise is at least this');
      if (!fuOk.length) { out.kNote = [`not staged: no creatinine from the anchor day to day ${X.fu}`, ...notes].join('; '); return out; }
      const ratioPts = fuOk.filter((x) => x.d <= 7);
      const ratio = ratioPts.length ? Math.max(...ratioPts.map((x) => x.r.num)) / b.r.num : 0;
      const seq = [b, ...pre.filter((x) => x !== b && x.r.date > b.r.date && !x.r.qual), ...fuOk].sort((p, q) => p.r.date - q.r.date);
      let rise48 = false;
      for (let j = 0; j < seq.length; j++) {
        if (!fuOk.includes(seq[j])) continue;
        for (let i = 0; i < j; i++) if (seq[j].r.date - seq[i].r.date <= 2 * DAY && seq[j].r.num - seq[i].r.num >= 0.3 - 1e-9) rise48 = true;
      }
      const peakV = Math.max(...fuOk.map((x) => x.r.num));
      let stage = 0;
      if (ratio >= 3 || (peakV >= 4 && (rise48 || ratio >= 1.5))) stage = 3; else if (ratio >= 2) stage = 2; else if (ratio >= 1.5 || rise48) stage = 1;
      out.aki = stage;
      if (!ratioPts.length) notes.push('no follow-up value up to day 7, so only the 48-hour rise was checked');
      out.kNote = notes.join('; ');
      return out;
    };
    if (mode !== 'none') {
      L(`Window: ${winText(defW)}${cal ? ', counted in calendar days (times of day ignored)' : ', counted exactly to the minute'}.`);
      for (const lab of labs) { const w = winOf(lab); if (w !== defW) L(`${lab} has its own window: ${winText(w)}.`); }
      L(`Pick: ${PICK_TEXT[pickM]}${pickM === 'nearest' ? `; ties go to the result ${prefer} the anchor` : ''}.`);
      for (const an of anchors) {
        const w = { id: pid(an.mrn), type: an.type, label: an.label, date: sd(an.mrn, an.date), cells: {} };
        for (const lab of labs) {
          const W = winOf(lab);
          stats[lab].anchors++;
          const all = (recsBy.get(an.mrn + '|' + lab) || []).map((r) => ({ r, d: dayDiff(r.date, an.date), exact: (r.date - an.date) / DAY }));
          const list = all.filter((x) => x.d >= -W.before && x.d <= W.after);
          // distance to the nearest result on each side, for the coverage chart
          let nb = null, na = null;
          for (const x of all) { if (x.d <= 0 && (nb == null || -x.d < nb)) nb = -x.d; if (x.d >= 0 && (na == null || x.d < na)) na = x.d; }
          stats[lab].dist.push({ b: nb, a: na });
          const base = { id: pid(an.mrn), type: an.type, label: an.label, adate: sd(an.mrn, an.date), lab, unit: labUnit[lab], n: list.length, mrn: an.mrn, anchor: an };
          const dd = (x) => (cal ? x.d : round(x.exact, 2));
          if (!list.length) {
            // why is this cell empty?
            let why;
            if (!labMrnSet.has(an.mrn)) why = MISS[0];
            else {
              const raw = allBy.get(an.mrn + '|' + lab) || [];
              const inWin = raw.filter((r) => r.excluded && r.date != null && (() => { const d = dayDiff(r.date, an.date); return d >= -W.before && d <= W.after; })());
              if (!raw.length) why = MISS[1];
              else if (inWin.length) { why = MISS[3]; for (const r of inWin) stats[lab].cleanWhy[r.excluded] = (stats[lab].cleanWhy[r.excluded] || 0) + 1; }
              else why = MISS[2];
            }
            stats[lab].miss[why]++;
            const out = all.length ? all.reduce((b, x) => (Math.abs(x.d) < Math.abs(b.d) ? x : b)) : null;
            const nearTxt = out ? `nearest is ${Math.abs(Math.round(out.d))} day${Math.abs(Math.round(out.d)) === 1 ? '' : 's'} ${out.d < 0 ? 'before' : 'after'}` : 'no results for this patient';
            matched.push({ ...base, value: null, qual: '', rdate: null, days: null, flags: `missing: ${why.toLowerCase()}; ${nearTxt}`, abn: '', ref: '', row: '', near: out ? dd(out) : null, miss: why });
            w.cells[lab] = { value: null, days: null, n: 0, near: out ? dd(out) : null, miss: why };
            if (X && labAnalyte[lab] === 'creat' && labUnit[lab] === 'mg/dL') Object.assign(w.cells[lab], kdigoOf(all, W));
            continue;
          }
          stats[lab].hit++;
          const one = (x) => ({ ...base, value: x.r.num, qual: x.r.qual, rdate: sd(an.mrn, x.r.date), days: dd(x), flags: x.r.flags.join('; '), abn: x.r.abn, ref: refText(x.r), row: x.r.row, rec: x.r });
          let chosen = null;
          if (pickM === 'all') { for (const x of list) matched.push(one(x)); w.cells[lab] = { value: list.map((x) => x.r.num).join(', '), days: list.map(dd).join(', '), n: list.length, picked: list.map((x) => x.r) }; continue; }
          if (pickM === 'first') chosen = list[0];
          else if (pickM === 'last') chosen = list[list.length - 1];
          else if (pickM === 'min' || pickM === 'max') chosen = list.reduce((b, x) => (pickM === 'min' ? (x.r.num < b.r.num ? x : b) : (x.r.num > b.r.num ? x : b)));
          else if (pickM === 'nearest') {
            chosen = [...list].sort((x, y) => {
              const da = Math.abs(x.d) - Math.abs(y.d);
              if (da) return da;
              const sx = Math.sign(x.exact), sy = Math.sign(y.exact);
              if (sx !== sy) return prefer === 'before' ? sx - sy : sy - sx;
              return Math.abs(x.exact) - Math.abs(y.exact) || String(x.r.row).localeCompare(String(y.r.row), undefined, { numeric: true });
            })[0];
          }
          let cell;
          if (chosen && chosen.r.sameTime && list.some((x) => x !== chosen && x.r.date === chosen.r.date)) {
            const others = list.filter((x) => x !== chosen && x.r.date === chosen.r.date);
            if (conflict === 'blank') {
              matched.push({ ...base, value: null, qual: '', rdate: sd(an.mrn, chosen.r.date), days: dd(chosen), flags: `left blank: ${others.length + 1} different values at the same time (rows ${[chosen, ...others].map((x) => x.r.row).join(', ')})`, abn: '', ref: '', row: '', near: null });
              w.cells[lab] = { value: null, days: null, n: list.length, conflict: true, miss: MISS[4] };
              if (X && labAnalyte[lab] === 'creat' && labUnit[lab] === 'mg/dL') Object.assign(w.cells[lab], kdigoOf(all, W));
              stats[lab].hit--; stats[lab].miss[MISS[4]]++; nConfPick++;
              continue;
            }
const tie = [chosen, ...others], said = `another value at the same time: ${others.map((x) => x.r.num + ' (row ' + x.r.row + ')').join(', ')}`;
            if (conflict === 'first' || pickM === 'min' || pickM === 'max') chosen = { ...chosen, conflictNote: `${said}; kept ${pickM === 'min' ? 'the lowest' : pickM === 'max' ? 'the highest' : 'the first row in the file'}` };
            else if (tie.some((x) => x.r.qual)) chosen = { ...chosen, conflictNote: `${said}; kept the first row, because a value with < or > cannot be compared or averaged` };
            else if (conflict === 'mean') { const mean = +(tie.reduce((a, x) => a + x.r.num, 0) / tie.length).toPrecision(12); chosen = { ...chosen, r: { ...chosen.r, num: mean, abn: tie.every((x) => x.r.abn === chosen.r.abn) ? chosen.r.abn : '', row: tie.map((x) => x.r.row).join(', ') }, conflictNote: `mean of ${tie.length} different values at the same time (${tie.map((x) => x.r.num).join(', ')})` }; }
            else { const v = tie.reduce((b, x) => ((conflict === 'max' ? x.r.num > b.r.num : x.r.num < b.r.num) ? x : b)); chosen = { ...v, conflictNote: `the ${conflict === 'max' ? 'highest' : 'lowest'} of ${tie.length} different values at the same time (${tie.map((x) => x.r.num).join(', ')})` }; }
            nConfPick++;
          }
          if (chosen && (pickM === 'min' || pickM === 'max') && list.length > 1) {
            // a "<" value could be lower, and a ">" value higher, than its number shows
            const unsure = list.filter((x) => x !== chosen && (pickM === 'min' ? /^</.test(x.r.qual) : /^>/.test(x.r.qual)));
            if (unsure.length || (pickM === 'min' ? /^>/.test(chosen.r.qual) : /^</.test(chosen.r.qual))) chosen = { ...chosen, conflictNote: `order uncertain: a censored value in the window may be ${pickM === 'min' ? 'lower' : 'higher'} than the one picked` };
          }
          if (chosen) {
            const o = one(chosen);
            if (chosen.conflictNote) o.flags = [o.flags, chosen.conflictNote].filter(Boolean).join('; ');
            if (list.length > 1) o.flags = [o.flags, `${list.length - 1} other value(s) in window`].filter(Boolean).join('; ');
            matched.push(o);
            cell = { value: o.value, qual: o.qual, days: o.days, n: list.length, picked: [chosen.r], base: chosen.r, note: chosen.conflictNote || '' };
          } else {
            const vals = list.map((x) => x.r.num);
            const nC = list.filter((x) => x.r.qual).length;
            if (nC && censAgg === 'block') {
              // Labs second pass, fix D: no silent number for a mean or median that includes censored values
              const why = `${pickM} not computed: ${nC} of ${vals.length} values are censored (${list.filter((x) => x.r.qual).map((x) => x.r.qual + x.r.num).join(', ')}); choose a substitution method to compute it`;
              matched.push({ ...base, value: null, qual: '', rdate: null, days: null, flags: why, abn: '', ref: '', row: list.map((x) => x.r.row).join(', '), miss: MISS[5] });
              w.cells[lab] = { value: null, days: null, n: list.length, blocked: true, miss: MISS[5], note: why, picked: list.map((x) => x.r) };
              stats[lab].hit--; stats[lab].miss[MISS[5]]++;
              if (X && labAnalyte[lab] === 'creat' && labUnit[lab] === 'mg/dL') Object.assign(w.cells[lab], kdigoOf(all, W));
              continue;
            }
            const v = pickM === 'mean' ? vals.reduce((s, x) => s + x, 0) / vals.length : median(vals);
            const meth = nC ? `; ${nC} censored value(s) counted at the reported limit${cens === 'half' ? ' ("<" values at half the limit)' : ''} (substitution method)` : '';
            matched.push({ ...base, value: round(v, 3), qual: nC ? `${pickM} includes < or >` : '', rdate: null, days: null, flags: `${pickM} of ${vals.length} value(s), days ${dd(list[0])}…${dd(list[list.length - 1])}${meth}`, abn: '', ref: '', row: list.map((x) => x.r.row).join(', ') });
            cell = { value: round(v, 3), qual: nC ? `${pickM} includes < or >` : '', days: null, n: list.length, picked: list.map((x) => x.r), base: { num: round(v, 3), date: an.date }, note: meth.replace(/^; /, '') };
          }
          // extra measures after the anchor
          if (X && cell.base) {
            const b = cell.base;
            const fu = all.filter((x) => x.d > 0 && x.d <= X.fu && x.r !== b);
            if (fu.length) {
              const pk = fu.reduce((m, x) => (x.r.num > m.r.num ? x : m)), nd = fu.reduce((m, x) => (x.r.num < m.r.num ? x : m));
              Object.assign(cell, { peak: pk.r.num, peakDay: dd(pk), low: nd.r.num, lowDay: dd(nd), dPeak: round(pk.r.num - b.num, 3), pLow: b.num ? round(((nd.r.num - b.num) / b.num) * 100, 1) : null });
            }
            const ana = labAnalyte[lab];
            if (ana === 'platelets' && cell.low != null && b.num > 0) cell.pltFall = round(((b.num - Math.min(cell.low, b.num)) / b.num) * 100, 1);
          }
          if (X && labAnalyte[lab] === 'creat' && labUnit[lab] === 'mg/dL') Object.assign(cell, kdigoOf(all, W));
          w.cells[lab] = cell;
        }
        wide.push(w);
      }
      if (nConfPick) L(`${nConfPick} picked values had a second, different value at the same time: ${conflict === 'blank' ? 'left blank' : `used ${{ first: 'the first row in the file', mean: 'their mean', max: 'the highest', min: 'the lowest' }[conflict]} and flagged it`}.`);
      for (const lab of labs) L(`${lab}: a result in the window for ${stats[lab].hit} of ${stats[lab].anchors} anchor dates.`);
      if (X) L(`Extra measures: highest and lowest value from day 1 to day ${X.fu} after the anchor, change from the matched value, and platelet fall in percent from the matched value.`);
      if (X && Object.values(labAnalyte).includes('creat')) L(`KDIGO creatinine staging (laboratory criteria only, urine output not used): baseline = the ${KRULE[kbase]} within ${cfg.kLook != null && cfg.kLook !== '' ? cfg.kLook + ' days' : "the creatinine window's days before"}; values on or after the anchor day are follow-up only and never the baseline. Stage 1 = rise of 0.3 mg/dL or more within 48 hours ending at a follow-up value, or a follow-up value up to day 7 at 1.5 to 1.9 times the baseline; stage 2 = 2.0 to 2.9 times; stage 3 = 3 times or more, or 4.0 mg/dL or more with an acute rise. Blank with a reason when there is no baseline, no follow-up, or a censored baseline. A single value is never staged.`);
    }
    const nPatients = new Set(anchors.map((a) => a.mrn)).size;
    let missing = null;
    if (mode !== 'none') {
      const per = labs.map((l) => { const st = stats[l]; return { lab: l, total: st.anchors, have: st.hit, na: st.anchors - st.hit, why: st.miss, cleanWhy: st.cleanWhy }; });
      const cells = per.reduce((t, p) => t + p.total, 0), na = per.reduce((t, p) => t + p.na, 0);
      const rowsAny = wide.filter((w) => labs.some((l) => !((w.cells[l] || {}).n > 0) || (w.cells[l] || {}).conflict || (w.cells[l] || {}).blocked)).length;
      missing = { per, cells, na, rows: wide.length, rowsAny, reasons: MISS };
      L(`Missing data: ${na} of ${cells} lab cells are empty (${cells ? Math.round((na / cells) * 1000) / 10 : 0}%); ${rowsAny} of ${wide.length} rows have at least one empty lab.`);
    }
    const full = wide.filter((w) => labs.every((l) => (w.cells[l] || {}).n > 0 && !(w.cells[l] || {}).blocked && !(w.cells[l] || {}).conflict)).length;
    // the project owner, Dec 18 2026 round 2: for each MRN, how many unique non-blank results the lab file has, how many are left after cleaning
    // (any date), and how many fall inside the window of one of its anchor dates. MRNs in the anchor file come first, in file order;
    // MRNs that are only in the lab file follow. "Unique" = one per result date and value (exact repeats counted once).
    let mrnCov = null;
    if (mode !== 'none') {
      const ancBy = groupBy(anchors, (x) => x.mrn);
      const order = [...new Set(anchors.map((x) => x.mrn))];
      const labOnly = [...new Set(recs.filter((r) => r.mrn && !r.calc).map((r) => r.mrn))].filter((m) => !ancBy.has(m)).sort();
      const byML = groupBy(recs.filter((r) => r.mrn && !r.calc && labs.includes(r.lab)), (r) => r.mrn + '|' + r.lab);
      const rowsC = [];
      for (const m of [...order, ...labOnly]) {
        const per = {};
        let inLab = false;
        for (const lab of labs) {
          const list = byML.get(m + '|' + lab) || [];
          if (list.length) inLab = true;
          const rawK = new Set(), clnK = new Set(), winK = new Set();
          for (const r of list) {
            const rv = r.rawValue == null ? '' : String(r.rawValue).trim();
            if (rv !== '') rawK.add((r.date ?? '') + '|' + rv);
            if (!r.excluded && !r.copyOf && r.num != null) {
              const k = (r.date ?? '') + '|' + r.num + '|' + (r.qual || '');
              clnK.add(k);
              const W = winOf(lab);
              if (r.date != null && (ancBy.get(m) || []).some((an) => { const d = dayDiff(r.date, an.date); return d >= -W.before && d <= W.after; })) winK.add(k);
            }
          }
          per[lab] = { raw: rawK.size, clean: clnK.size, win: winK.size };
        }
        if (!inLab && recs.some((r) => r.mrn === m)) inLab = true;
        rowsC.push({ mrn: m, id: pid(m), inAnchor: ancBy.has(m), nAnchors: (ancBy.get(m) || []).length, inLab, per });
      }
      const A = rowsC.filter((r) => r.inAnchor);
      const tot = Object.fromEntries(labs.map((l) => [l, { anyRaw: A.filter((r) => r.per[l].raw > 0).length, anyClean: A.filter((r) => r.per[l].clean > 0).length, anyWin: A.filter((r) => r.per[l].win > 0).length }]));
      mrnCov = { rows: rowsC, nAnchorMrn: A.length, notInLab: A.filter((r) => !r.inLab).length, labOnly: labOnly.length, tot };
      L(`MRN coverage: ${A.length} MRNs in the anchor dates; ${A.length - mrnCov.notInLab} have rows in the lab file, ${mrnCov.notInLab} have none; ${labOnly.length} MRNs in the lab file have no anchor date.`);
    }
    const summary = reviewSummary(recs, idAttn, droppedLabs);
    return {
      recs, labs, labUnit, labAnalyte, matched, wide, anchors, log, flagCounts, noteCounts, exCounts, stats, mode, pickM, prefer, cal, defW, winOf, extra: X, egfr: egfrInfo,
      key: keyRows, pid, sd, deid: !!D.on, shift: !!(D.on && D.shift), shiftMax: D.shiftMax, cens, conflict, nConf: nConfPick, nCopy, nSameTime, dupOn, dayOn, dayKeep, nDay, multi, nSeveral, multiType: anchors.some((a) => a.type), plaus, dateOrder: dOrder, dateOrders: dUsed,
      missing, ownRange: Object.values(rangeUsed).some((r) => r.own), rangeUsed, summary, idAttn, censAgg, kbase, kLook: cfg.kLook ?? null, kRule: KRULE[kbase], mapHistory: Array.isArray(cfg.mapHistory) ? cfg.mapHistory : [], unitFixList: fixList, unitChoices, unitReview, nameReview: !!cfg.nameReview, droppedLabs, blankVal, blankValBy, keepLeftOut: !!cfg.keepLeftOut, mrnCov, nDayBlock, nPatients, full, usedAnalytes: usedAnalytes.map((a) => ({ name: a.name, unit: a.unit, ...limitsOf(a) })), reusedKey: !!(D.key && D.key.length),
    };
  }
  const ST_OK = 'Accepted', ST_REV = 'Needs review', ST_EX = 'Excluded from quantitative analysis';
  // the review summary shown before saving; each key also filters the rows behind its number (drill-down)
  const REVIEW_KEYS = [
    { key: 'imported', label: 'Rows imported', test: (r) => !r.calc },
    { key: 'accepted', label: 'Accepted', test: (r) => r.status === ST_OK },
    { key: 'review', label: 'Needs review', test: (r) => r.status === ST_REV },
    { key: 'excluded', label: 'Excluded from quantitative analysis', test: (r) => r.status === ST_EX },
    { key: 'missingUnit', label: 'Missing unit', test: (r) => r.unitStatus === 'missing unit' },
    { key: 'unknownUnit', label: 'Unrecognised unit', test: (r) => r.unitStatus === 'unrecognised unit' },
    { key: 'notConv', label: 'Recognised unit, no conversion', test: (r) => r.unitStatus === 'recognised, not convertible' },
    { key: 'spelling', label: 'Unit read from a spelling guess', test: (r) => r.unitStatus === 'spelling guess' },
    { key: 'resolved', label: 'Unit resolved by you', test: (r) => !!r.resolved },
    { key: 'unitKept', label: 'Unit kept as the standard unit by your choice (a different unit or blank)', choice: true, test: (r) => r.unitStatus === 'kept as the standard unit by your choice' && r.flags.some((f) => /by your choice \(number not changed\)/.test(f)) },
    { key: 'unitConv', label: 'Unit converted by your choice', choice: true, test: (r) => r.unitStatus === 'converted by your choice' },
    { key: 'unitOut', label: 'Unit left out by your choice', choice: true, test: (r) => r.unitStatus === 'left out by your choice' },
    { key: 'unitNone', label: 'Unit with no choice made (left out)', choice: true, test: (r) => r.unitStatus === 'no unit choice made' || r.unitStatus === 'conversion not available' },
    { key: 'plaus', label: 'Outside a plausibility limit', test: (r) => r.excluded === 'outside plausibility limit' || !!r.restored },
    { key: 'restored', label: 'Restored by you', test: (r) => !!r.restored },
    { key: 'duplicates', label: 'Duplicates (exact repeats or same-day extras)', test: (r) => !!r.copyOf || r.excluded === 'duplicate' || r.excluded === 'other result same day' },
    { key: 'sameTime', label: 'Two different values at the same time', test: (r) => !!r.sameTime },
    { key: 'censored', label: 'Censored values (<, >, ≤, ≥)', test: (r) => r.kind === 'censored' },
    { key: 'ids', label: 'Rows with an ID needing attention', test: (r) => !!r.idAttn },
  ];
  function reviewSummary(recs, idAttn, dropped) {
    const out = { counts: {}, labels: {}, idGroups: (idAttn || []).length, nameOut: Object.values(dropped || {}).reduce((t, n) => t + n, 0), namesOut: Object.keys(dropped || {}).length };
    for (const k of REVIEW_KEYS) { out.counts[k.key] = recs.filter(k.test).length; out.labels[k.key] = k.label; }
    return out;
  }
  function reviewRows(res, key) { const k = REVIEW_KEYS.find((x) => x.key === key); return k ? res.recs.filter(k.test) : []; }
  const ENGINE_VERSION = 'TAL Labs engine 2026-12-19 (blank values first, more units, conversion list)';
  function refText(r) {
    if (r.refBad) return String(r.rawRange ?? '') + ' (does not fit unit)';
    if (r.refLow == null && r.refHigh == null) return '';
    if (r.refLow == null) return '<' + r.refHigh;
    if (r.refHigh == null) return '>' + r.refLow;
    return r.refLow + '–' + r.refHigh;
  }

  /* ---------- coverage: share of anchors with a result if the window were ±s days ---------- */
  function coverage(res, maxDays) {
    const out = {};
    for (const lab of res.labs) {
      const dist = res.stats[lab].dist;
      const pts = [];
      for (let s = 0; s <= maxDays; s++) {
        const n = dist.filter((x) => (x.b != null && x.b <= s) || (x.a != null && x.a <= s)).length;
        pts.push(dist.length ? n / dist.length : 0);
      }
      out[lab] = pts;
    }
    return out;
  }

  /* ---------- a methods paragraph for the manuscript ---------- */
  function methodsText(res, opts) {
    const o = opts || {};
    const P = [];
    const anchorWord = o.anchorWord || 'index date';
    P.push(`Laboratory results were exported from the electronic health record and processed with a browser-based script (Lab cleaner and window matcher${o.date ? `, run ${o.date}` : ''}).`);
    const conv = res.usedAnalytes.length ? `Units were harmonised to a single unit per test (${res.usedAnalytes.map((a) => `${a.name}, ${a.unit}`).join('; ')}) using standard conversion factors.` : '';
    if (conv) P.push(conv);
    const ex = [];
    if (res.plaus || res.ownRange) ex.push('values outside predefined plausible ranges (to remove data-entry and unit errors)');
    ex.push('non-numeric results');
    if (res.cens === 'exclude') ex.push('results reported as below or above a detection limit');
    ex.push('results without a usable date or patient identifier');
    P.push(`We excluded ${ex.slice(0, -1).join(', ')}${ex.length > 1 ? ' and ' : ''}${ex[ex.length - 1]}.`);
    if (res.cens === 'half') P.push('Results below the detection limit were set to half the limit.');
    else if (res.cens === 'keep') P.push('Results reported as below or above a detection limit were kept with their qualifier and are not exact values.');
    if (res.censAgg === 'asset') P.push(`Means and medians that included results below or above a detection limit were computed by substituting the reported limit${res.cens === 'half' ? ' (half the limit for results below it)' : ''}.`);
    else P.push('Means and medians were not computed when they would have included a result below or above a detection limit.');
    const nOutName = Object.values(res.droppedLabs || {}).reduce((t, n) => t + n, 0);
    if (res.blankVal) P.push(`Rows with a blank result value (${res.blankVal}) were removed first, before any other step.`);
    if (res.nameReview && nOutName) P.push(`Before cleaning, every test name in the export was reviewed; ${nOutName} result${nOutName === 1 ? '' : 's'} under ${Object.keys(res.droppedLabs).length} name${Object.keys(res.droppedLabs).length === 1 ? '' : 's'} that did not belong to the test of interest ${nOutName === 1 ? 'was' : 'were'} excluded.`);
    if ((res.unitChoices || []).length) {
      const by = (a) => res.unitChoices.filter((c) => c.action === a);
      const rs = (l) => l.reduce((t, c) => t + c.rows, 0);
      const cv = by('convert').filter((c) => c.factor);
      const parts = [];
      const nr = (n) => `${n} result${n === 1 ? '' : 's'} ${n === 1 ? 'was' : 'were'}`;
      if (cv.length) parts.push(`${nr(rs(cv))} converted (${cv.map((c) => `${c.lab} ${c.unit} to ${c.to}`).join('; ')}) with sourced conversion factors (listed with their sources in the Unit choices and Conversion factors sheets)`);
      const df = by('default').filter((c) => c.unit !== c.to);
      if (df.length) parts.push(`${nr(rs(df))} reported with a blank or different unit and assigned the standard unit by the investigator`);
      const out = res.unitChoices.filter((c) => c.action === 'exclude' || !c.action || (c.action === 'convert' && !c.factor));
      if (out.length) parts.push(`${nr(rs(out))} excluded because of ${out.length === 1 ? 'their unit' : 'their units'}`);
      P.push(`Before cleaning, every unit reported for each test was reviewed by the investigator and either accepted as the test's standard unit, converted, or excluded${parts.length ? '; ' + parts.join(', ') : ''}.`);
      P.push('Plausibility limits were used only to remove impossible values; they are not reference intervals.');
    } else P.push('Results with a missing, unrecognised or non-convertible unit were excluded from quantitative analysis unless the investigator assigned the unit with a documented reason. Plausibility limits were used only to remove impossible values; they are not reference intervals.');
    if (res.mode === 'none') {
      if (res.dupOn) P.push('Exact duplicate results (same patient, test, time and value, including a result reported in two units when the values matched exactly after unit conversion) were removed.');
      if (res.dayOn) P.push(`When a patient had more than one result for a test on the same day, the ${{ first: 'first', last: 'last', max: 'highest', min: 'lowest', mean: 'mean' }[res.dayKeep]} ${res.dayKeep === 'mean' ? 'was used' : 'result was kept'}.`);
    } else P.push(`Repeated results were not removed before matching; repeats of the same result counted once${res.nConf ? `, and when two different values had the same time the ${res.conflict === 'blank' ? 'value was set to missing' : res.conflict !== 'first' ? `${{ mean: 'mean', max: 'highest value', min: 'lowest value' }[res.conflict]} was used` : 'first record was kept'}` : ''}.`);
    if (res.egfr) P.push('eGFR was calculated from serum creatinine with the 2021 CKD-EPI creatinine equation, without a race term, for patients aged 18 years or older.');
    if (res.mode !== 'none') {
      const per = res.labs.filter((l) => res.winOf(l) !== res.defW).map((l) => `${l} ${winText(res.winOf(l), anchorWord)}`);
      const MP = { nearest: `value nearest to the ${anchorWord}`, first: 'first value', last: 'last value', min: 'lowest value', max: 'highest value', mean: 'mean of all values', median: 'median of all values', all: 'all values' };
      const dys = (n) => `${n} day${n === 1 ? '' : 's'}`;
      const several = res.mode === 'sheet' && res.nSeveral ? ` For patients with more than one ${anchorWord}, ${res.multi === 'each' ? `each ${anchorWord} was analysed separately` : `the ${res.multi === 'first' ? 'earliest' : 'latest'} was used`}.` : '';
      P.push(`For each ${anchorWord}${res.mode === 'fixed' ? ' (one fixed date for all patients)' : ''}, we selected the ${MP[res.pickM]} within a window ${winText(res.defW, anchorWord)}${res.cal ? ', counted in calendar days' : ''}${per.length ? ` (${per.join('; ')})` : ''}${res.pickM === 'nearest' ? `; when two results were equally close, the one ${res.prefer} the ${anchorWord} was used` : ''}.${several}`);
      const cov = res.labs.map((l) => ({ l, p: res.stats[l].anchors ? Math.round((res.stats[l].hit / res.stats[l].anchors) * 100) : 0 })).sort((a, b) => a.p - b.p);
      if (cov.length) P.push(`Of ${res.wide.length} ${anchorWord}s in ${res.nPatients} patients, ${res.full} (${res.wide.length ? Math.round((res.full / res.wide.length) * 100) : 0}%) had a value for every test; availability ranged from ${cov[0].p}% (${cov[0].l}) to ${cov[cov.length - 1].p}% (${cov[cov.length - 1].l}).`);
      if (res.extra) {
        const ana = Object.values(res.labAnalyte);
        P.push(`We also recorded the highest and lowest values from day 1 to day ${res.extra.fu} after the ${anchorWord}${ana.includes('creat') ? `; acute kidney injury was staged with KDIGO serum creatinine criteria (an increase of 0.3 mg/dL or more within 48 hours, or 1.5, 2 or 3 times the baseline value within 7 days), without urine output, using as baseline the ${res.kRule || 'most recent before the anchor'} creatinine before the ${anchorWord}; values on or after the ${anchorWord} were never used as the baseline` : ''}${ana.includes('platelets') ? '; platelet fall was expressed as the percent decrease from baseline to the lowest count' : ''}.`);
      }
    }
    if (res.deid) P.push(`Patient identifiers were replaced with random study identifiers${res.shift ? ` and all dates were shifted by a random offset of up to ${res.shiftMax} days per patient, preserving intervals` : ''}; the linkage key was stored separately from the analysis data.`);
    return P.join(' ');
  }

  /* ---------- tables for the workbook ---------- */
  // the share of anchors with a clean result for a few window sizes (same days on each side), and for the window you used
  const WIN_SIZES = [0, 1, 3, 7, 14, 30, 60, 90, 180, 365];
  function windowCoverage(res) {
    const rows = [];
    const cur = res.defW || { before: 0, after: 0 };
    const sizes = [...new Set([...WIN_SIZES, Math.max(cur.before, cur.after)])].sort((x, y) => x - y);
    for (const s of sizes) {
      const per = {};
      for (const lab of res.labs) { const dist = res.stats[lab].dist; const n = dist.filter((x) => (x.b != null && x.b <= s) || (x.a != null && x.a <= s)).length; per[lab] = { n, pct: dist.length ? round((n / dist.length) * 100, 1) : '' }; }
      rows.push({ days: s, label: `${s} day${s === 1 ? '' : 's'} each side`, per });
    }
    const perU = {};
    for (const lab of res.labs) { const st = res.stats[lab]; const w = res.winOf(lab); perU[lab] = { n: st.hit, pct: st.anchors ? round((st.hit / st.anchors) * 100, 1) : '', w }; }
    const ws = [...new Set(res.labs.map((l) => `${perU[l].w.before} days before, ${perU[l].w.after} after`))];
    rows.push({ days: null, label: `Your window: ${ws.join('; ')}`, per: perU, mine: true });
    return { rows };
  }
  // for each lab: the plausibility range used, its source, and the rows it removed (below, above) or you restored
  function plausRows(res) {
    const out = [];
    const labsAll = [...new Set(res.recs.filter((r) => !r.calc).map((r) => r.lab))];
    for (const lab of labsAll) {
      const R = (res.rangeUsed || {})[lab];
      const an = res.recs.find((r) => r.lab === lab && r.analyte);
      const a = an ? ANALYTE_BY_ID[an.analyte] : null;
      if (!R && !a) continue;
      const used = !!(R && (res.plaus || R.own));
      const lo = R ? R.lo : a.min, hi = R ? R.hi : a.max;
      let below = 0, above = 0, restored = 0;
      for (const r of res.recs) {
        if (r.lab !== lab || !r.plaus) continue;
        if (r.restored) { restored++; continue; }
        if (r.excluded !== 'outside plausibility limit') continue;
        if (r.plaus.lo != null && r.num < r.plaus.lo) below++; else above++;
      }
      out.push({ lab, unit: R ? R.unit || '' : a.unit, lo, hi, used, src: R ? R.src || 'built-in limit' : 'built-in limit (not used)', below, above, removed: below + above, restored });
    }
    return out;
  }
  // Every conversion TAL can use, with its factor and source: the listed factors per lab, then the same-kind rules for any lab.
  // Shown on the Labs page and saved in every workbook (the project owner, Dec 19 2026: "listed and added").
  const FAM_NAME = { mass: 'mass per volume', amount: 'amount per volume', cells: 'cells per volume', activity: 'activity (U, IU) per volume', 'per day': 'amount per 24 hours', time: 'time', pressure: 'pressure' };
  function conversionTable() {
    const rows = [];
    for (const a of ANALYTES) for (const u of Object.keys(a.conv || {})) {
      const c = a.conv[u]; const src = CONV_SRC[a.id + '|' + u];
      rows.push({ lab: a.name, std: a.unit, from: u, factor: typeof c === 'function' ? 'NGSP equation: % = 0.09148 × mmol/mol + 2.152' : `× ${tidyN(c)}`, example: typeof c === 'function' ? `48 mmol/mol → ${tidyN(c(48))} %` : `1 ${u} → ${tidyN(c)} ${a.unit}`, src: src || 'not offered: no published source listed' });
    }
    const fam = {};
    for (const [u, [f, v]] of Object.entries(DIM)) (fam[f] || (fam[f] = [])).push([u, v]);
    for (const [f, list] of Object.entries(fam)) {
      list.sort((x, y) => y[1] - x[1]);
      rows.push({ lab: 'Any lab', std: FAM_NAME[f] || f, from: list.map((x) => x[0]).join(', '), factor: 'by the ratio of the units', example: f === 'pressure' ? '1 kPa → 7.50062 mmHg' : f === 'mass' ? '1 g/L → 0.1 g/dL; 12000 mg/dL → 12 g/dL' : f === 'time' ? '1 min → 60 s' : `1 ${list[0][0]} → ${tidyN(list[0][1] / list[1][1])} ${list[1][0]}`, src: f === 'pressure' ? SRC_MMHG : f === 'time' ? 'exact, from the definition of the minute (60 s)' : SRC_PREFIX });
    }
    return rows;
  }
  function tables(res, opts) {
    const o = opts || {};
    const idH = res.deid ? 'Study ID' : 'MRN';
    const scrub = res.deid ? scrubText : (x) => x;
    const multiType = res.anchors.some((a) => a.type);
    const T = [];
    const dict = [];
    const describe = (sheet, col, text) => dict.push([sheet, col, text]);
    const keepOut0 = o.keepLeftOut != null ? !!o.keepLeftOut : !!res.keepLeftOut;
    // the project owner, Dec 18 2026 round 2: anchor rows with no value are not saved (counted in the Review summary and listed in MRN coverage),
    // unless "Also save the left-out rows" is on
    const hasVal = (c) => c && c.value != null && c.value !== '';
    // a pipeline step keeps every anchor row (o.keepBlank), so the next step still sees each patient
    const keepBlank = o.keepBlank != null ? !!o.keepBlank : keepOut0;
    const wideSaved = keepBlank ? res.wide : res.wide.filter((w) => res.labs.some((l) => hasVal(w.cells[l])));
    const matchedSaved = keepBlank ? res.matched : res.matched.filter((m) => m.value != null && m.value !== '');
    if (res.mode !== 'none') {
      const wideH = [idH];
      if (multiType) wideH.push('Anchor type');
      wideH.push('Anchor label', 'Anchor date');
      const W1 = res.mode === 'fixed' || (res.multi !== 'each' && !multiType) ? 'One row per patient' : 'One row per anchor date';
      describe(W1, idH, res.deid ? 'Random study ID; the link to the MRN is only in the separate key file.' : 'Medical record number.');
      if (multiType) describe(W1, 'Anchor type', 'Which date column the anchor came from.');
      describe(W1, 'Anchor label', 'Label from the anchor sheet, such as the drug or scan type.');
      describe(W1, 'Anchor date', res.shift ? 'The anchor date, shifted by the patient\'s date shift.' : 'The date each lab was matched to.');
      for (const lab of res.labs) {
        const u = res.labUnit[lab] || 'no unit';
        const w = res.winOf(lab);
        wideH.push(`${lab} (${u})`, `${lab} qualifier`, `${lab} days from anchor`, `${lab} n in window`, `${lab} note`);
        describe(W1, `${lab} note`, 'Why a value is blank or uncertain: for example a mean not computed because of "<" or ">" values, or a min or max whose order is uncertain. Also names the substitution method when one was chosen.');
        describe(W1, `${lab} qualifier`, '< or > when the result was reported below or above a detection limit (the value column holds the number as set by "Results like <0.2"); "mean/median includes < or >" when an averaged value used such results. Blank for measured results.');
        describe(W1, `${lab} (${u})`, `${PICK_TEXT[res.pickM][0].toUpperCase() + PICK_TEXT[res.pickM].slice(1)} for ${lab}, ${winText(w)}. Blank means no result in the window.`);
        describe(W1, `${lab} days from anchor`, 'Days from the anchor to the result; negative is before.');
        describe(W1, `${lab} n in window`, 'How many usable results fell in the window.');
        if (res.extra) {
          wideH.push(`${lab} highest day 1-${res.extra.fu}`, `${lab} highest on day`, `${lab} lowest day 1-${res.extra.fu}`, `${lab} lowest on day`, `${lab} change to highest`, `${lab} % change to lowest`);
          describe(W1, `${lab} highest day 1-${res.extra.fu}`, `Highest value after the anchor, up to day ${res.extra.fu}.`);
          describe(W1, `${lab} change to highest`, 'Highest value after the anchor minus the matched value.');
          describe(W1, `${lab} % change to lowest`, 'Percent change from the matched value to the lowest value after the anchor.');
          if (res.labAnalyte[lab] === 'creat') {
            wideH.push(`${lab} KDIGO stage (lab criteria)`, `${lab} KDIGO baseline`, `${lab} KDIGO baseline day`, `${lab} KDIGO baseline rule`, `${lab} lowest before anchor`, `${lab} lowest before anchor day`, `${lab} KDIGO note`);
            describe(W1, `${lab} KDIGO stage (lab criteria)`, `0 to 3 from creatinine alone, against the baseline in the next column: 1 = rise of 0.3 mg/dL or more within 48 h ending at a follow-up value, or a follow-up value up to day 7 at 1.5 to 1.9 times baseline; 2 = 2 to 2.9 times; 3 = 3 times or more, or 4.0 mg/dL or more with an acute rise. Follow-up = anchor day to day ${res.extra.fu}. Urine output not used. Blank = not staged; the KDIGO note says why.`);
            describe(W1, `${lab} KDIGO baseline`, `The creatinine used as the baseline: the ${res.kRule}, within the look-back. Never a value on or after the anchor day. This can differ from the matched value, which is the value ${PICK_TEXT[res.pickM]}.`);
            describe(W1, `${lab} KDIGO baseline day`, 'Days from the anchor to the baseline value (always negative).');
            describe(W1, `${lab} lowest before anchor`, 'The lowest creatinine in the look-back before the anchor, shown for comparison whichever baseline rule was used.');
            describe(W1, `${lab} KDIGO note`, 'Why the stage is blank, which baseline was chosen when there were several, and how censored values were handled.');
          }
          if (res.labAnalyte[lab] === 'platelets') { wideH.push(`${lab} % fall to lowest`, `${lab} fall of 50% or more`); describe(W1, `${lab} fall of 50% or more`, 'Yes when the lowest count after the anchor is half the matched count or less. A screening flag, not a diagnosis.'); }
        }
      }
      const wideRows = wideSaved.map((w) => {
        const row = [w.id];
        if (multiType) row.push(w.type);
        row.push(scrub(w.label), { d: w.date });
        for (const lab of res.labs) {
          const c = w.cells[lab] || {};
          row.push(c.value ?? '', c.qual || '', c.days ?? '', c.n ?? 0, c.note || '');
          if (res.extra) {
            row.push(c.peak ?? '', c.peakDay ?? '', c.low ?? '', c.lowDay ?? '', c.dPeak ?? '', c.pLow ?? '');
            if (res.labAnalyte[lab] === 'creat') row.push(c.aki ?? '', c.kBase == null ? '' : (c.kBaseQual || '') + c.kBase, c.kBaseDay ?? '', c.kBase == null ? '' : c.kRule || '', c.kLow ?? '', c.kLowDay ?? '', c.kNote || '');
            if (res.labAnalyte[lab] === 'platelets') row.push(c.pltFall ?? '', c.pltFall == null ? '' : c.pltFall >= 50 ? 'Yes' : 'No');
          }
        }
        return row;
      });
      T.push({ name: W1, head: wideH, rows: wideRows, meta: { freezeCols: multiType ? 4 : 3 } });
      const mH = [idH, ...(multiType ? ['Anchor type'] : []), 'Anchor label', 'Anchor date', 'Lab', 'Value', 'Qualifier', 'Unit', 'Result date', 'Days from anchor', 'Values in window', 'Nearest outside window (days)', 'Abnormal', 'Reference range', 'Flags', 'Source row'];
      T.push({
        name: 'Matched values', head: mH,
        rows: matchedSaved.map((m) => [m.id, ...(multiType ? [m.type] : []), scrub(m.label), { d: m.adate }, m.lab, m.value ?? '', m.qual, m.unit, { d: m.rdate, t: true }, m.days ?? '', m.n, m.near ?? '', m.abn, m.ref, scrub(m.flags), m.row]),
        meta: { flagCol: mH.indexOf('Flags'), abnCol: mH.indexOf('Abnormal'), freezeCols: 1 },
      });
      describe('Matched values', 'Nearest outside window (days)', 'When nothing fell in the window: days to the nearest result outside it. Useful to judge whether a wider window would help.');
      const cov = res.labs.map((l) => {
        const st = res.stats[l];
        const hits = res.wide.map((w) => w.cells[l]).filter((c) => c && c.n > 0);
        const ds = hits.map((c) => (typeof c.days === 'number' ? Math.abs(c.days) : null)).filter((x) => x != null);
        const w = res.winOf(l);
        return [l, res.labUnit[l] || '', `${w.before} before to ${w.after} after`, st.anchors, st.hit, st.anchors ? round((st.hit / st.anchors) * 100, 1) : '', st.anchors - st.hit, ds.length ? median(ds) : '', hits.length ? median(hits.map((c) => c.n)) : ''];
      });
      if (res.missing) {
        const M = res.missing;
        const pc = (a, b) => (b ? round((a / b) * 100, 1) : '');
        const mrows = M.per.map((p) => [p.lab, p.total, p.have, p.na, pc(p.na, p.total), ...M.reasons.map((k) => p.why[k]), Object.entries(p.cleanWhy).map(([k, n]) => `${k}: ${n}`).join('; ')]);
        mrows.push(['All labs', M.cells, M.cells - M.na, M.na, pc(M.na, M.cells), ...M.reasons.map((k) => M.per.reduce((t, p) => t + p.why[k], 0)), '']);
        T.push({ name: 'Missing data', head: ['Lab', 'Rows (patients or anchor dates)', 'With a value', 'Missing (NA)', '% missing', ...M.reasons, 'Removed by cleaning, by reason'], rows: mrows, meta: { wrap: true } });
        describe('Missing data', 'Missing (NA)', 'Empty cells in the one-row sheet for this lab. The next columns split them by reason; they add up to this number.');
        describe('Missing data', 'Result only outside the window', 'The patient has this lab, but no result inside the window. A wider window may help; see the coverage sheet.');
        describe('Missing data', 'Value in the window was removed by cleaning', 'A result was inside the window but was left out, for example outside the range or an unknown unit. The last column says why.');
      }
      T.push({ name: 'Coverage by lab', head: ['Lab', 'Unit', 'Window (days)', 'Anchors', 'With a result', '% with a result', 'Missing', 'Median days from anchor (absolute)', 'Median results in window'], rows: cov });
      // how much each window size covers
      const wc = windowCoverage(res);
      T.push({ name: 'Window coverage', head: ['Window', ...res.labs.flatMap((l) => [`${l}: anchors with a result`, `${l}: % of anchors`])], rows: wc.rows.map((r) => [r.label, ...res.labs.flatMap((l) => [r.per[l].n, r.per[l].pct])]), meta: { wrap: true } });
      describe('Window coverage', 'Window', 'Days allowed on each side of the anchor date (the same before and after), and the window you used. A wider window finds more results but they are further from the anchor.');
      // per-MRN counts
      if (res.mrnCov) {
        const MC = res.mrnCov;
        const one = res.labs.length === 1;
        const mh = [idH, 'In the anchor file', 'Anchor dates', 'In the lab file', ...res.labs.flatMap((l) => one ? ['Results in the lab file (unique, not blank)', 'Results after cleaning (any date)', 'Results inside the window'] : [`${l}: in the lab file`, `${l}: after cleaning`, `${l}: inside the window`])];
        T.push({ name: 'MRN coverage', head: mh, rows: MC.rows.map((r) => [r.id, r.inAnchor ? 'Yes' : 'No', r.nAnchors, r.inLab ? 'Yes' : 'No', ...res.labs.flatMap((l) => [r.per[l].raw, r.per[l].clean, r.per[l].win])]), meta: { freezeCols: 1 } });
        describe('MRN coverage', idH, 'Every MRN in the anchor file, in file order, then MRNs that are only in the lab file.');
        describe('MRN coverage', one ? 'Results in the lab file (unique, not blank)' : `${res.labs[0]}: in the lab file`, 'Results with a value in the lab file for this MRN, counting a result with the same date and value once. Rows under lab names you left out are not counted.');
        describe('MRN coverage', one ? 'Results after cleaning (any date)' : `${res.labs[0]}: after cleaning`, 'Results left after cleaning (units, plausibility limits, repeats), at any date.');
        describe('MRN coverage', one ? 'Results inside the window' : `${res.labs[0]}: inside the window`, 'Clean results inside the window around any of this MRN\'s anchor dates.');
      }
    }
    // plausibility limits: the range used for each lab and how many rows it removed
    {
      const P = plausRows(res);
      if (P.length) {
        T.push({ name: 'Plausibility limits', head: ['Lab', 'Unit', 'Lowest kept', 'Highest kept', 'Used', 'Where the limits come from', 'Rows below the lowest', 'Rows above the highest', 'Rows removed', 'Restored by you'], rows: P.map((r) => [r.lab, r.unit, r.lo ?? '', r.hi ?? '', r.used ? 'Yes' : 'No (built-in limits off)', r.src, r.below, r.above, r.removed, r.restored]), meta: { wrap: true } });
        describe('Plausibility limits', 'Lowest kept', 'Values below this were left out as impossible (a typing or unit error). Not a reference interval or a diagnostic cut-off.');
        describe('Plausibility limits', 'Rows removed', 'Rows left out by this limit. They are counted in the Review summary and are not saved unless "Also save the left-out rows" is on.');
      }
    }
    // Labs second pass: provenance columns are added at the end, so the existing column positions do not move
    const cleanH = [idH, 'Lab', 'Lab name in export', 'Original value', 'Clean value', 'Qualifier', 'Original unit', 'Clean unit', 'Result date', 'Reference range', 'Abnormal', 'Used', 'Flags', 'Unit conversion', 'Source row', 'Status', 'Reason', 'Original patient ID', 'Recognised lab', 'Unit status', 'Conversion factor', 'Censored', 'Resolved or restored by you', 'Conversion source'];
    const anaName = (id) => (ANALYTE_BY_ID[id] ? ANALYTE_BY_ID[id].name : '');
    const byYou = (r) => [r.resolved ? `unit ${r.resolved.from ? '"' + r.resolved.from + '"' : '(blank)'} resolved as ${r.resolved.unit || 'no unit'}: ${r.resolved.reason}` : '', r.restored ? `restored: ${r.restored.reason}` : ''].filter(Boolean).join('; ');
    // Unit review (Dec 2026): the saved workbook holds only the rows that were kept, unless "also save the left-out rows" is on.
    // Every left-out row is still counted in the Review summary, with its reason.
    const keepOut = o.keepLeftOut != null ? !!o.keepLeftOut : !!res.keepLeftOut;
    const kept = keepOut ? res.recs : res.recs.filter((r) => !r.excluded);
    const ALLN = keepOut ? 'All rows cleaned' : 'Clean rows detail';
    const clean = kept.map((r) => [res.pid(r.mrn), r.lab, scrub(r.labOrig), res.deid && r.kind === 'text' ? '[text removed]' : r.rawValue ?? '', r.num ?? '', r.qual, r.rawUnit ?? '', r.unit, { d: res.sd(r.mrn, r.date), t: true }, refText(r), r.abn, r.excluded ? 'No: ' + r.excluded : 'Yes', res.deid ? scrub(r.flags.map((f) => (/^text result/.test(f) ? 'text result (text removed)' : f)).join('; ')) : r.flags.join('; '), r.notes.join('; '), r.row,
      r.status || '', res.deid ? scrub(r.reason || '') : r.reason || '', res.deid ? '[removed]' : r.rawMrn == null ? '' : String(r.rawMrn), r.calc ? 'eGFR (calculated)' : anaName(r.analyte) || 'not recognised', r.unitStatus || '', r.factor || '', r.kind === 'censored' ? `Yes (${r.qual}${parseValue(r.rawValue).num ?? ''})` : '', scrub(byYou(r)), r.factorSrc || (r.factor && r.analyte ? CONV_SRC[r.analyte + '|' + (String(r.factor).match(/\((.+) → /) || [])[1]] || '' : '')]);
    const cm = { flagCol: 12, abnCol: 10, usedCol: 11, freezeCols: 2 };
    if (res.mode === 'none') {
      const cH = [idH, 'Lab', 'Value', 'Qualifier', 'Unit', 'Result date', 'Reference range', 'Abnormal', 'Flags', 'Source row', 'Status', 'Reason'];
      // first in the list: it is the main table that "Save main table", the CSV and "Use in TAL tools" take (Dec 21 2026: they took Plausibility limits)
      T.unshift({ name: 'Clean results', head: cH, rows: res.recs.filter((r) => !r.excluded).map((r) => [res.pid(r.mrn), r.lab, r.num ?? '', r.qual, r.unit, { d: res.sd(r.mrn, r.date), t: true }, refText(r), r.abn, res.deid ? scrub(r.flags.join('; ')) : r.flags.join('; '), r.row, r.status || '', res.deid ? scrub(r.reason || '') : r.reason || '']), meta: { flagCol: 8, abnCol: 7, freezeCols: 2 } });
      describe('Clean results', 'Value', 'The cleaned number, in the unit in the next column. Only rows that passed cleaning' + (res.dupOn || res.dayOn ? ' and the duplicate tool' : '') + ' are here.');
    }
    T.push({ name: ALLN, head: cleanH, rows: clean, meta: cm });
    T.push({ name: 'Flagged rows', head: cleanH, rows: clean.filter((r) => r[12]), meta: cm });
    describe(ALLN, 'Used', keepOut ? 'Yes, or No with the reason the row was left out.' : 'Always Yes: the saved files hold only the rows that were kept. Left-out rows are counted in the Review summary.');
    describe(ALLN, 'Flags', 'Everything unusual about the row: values outside the range, unit problems, repeats, text results.');
    describe(ALLN, 'Clean value', 'The number after unit conversion' + (res.cens === 'half' ? '; values below a detection limit are half the limit.' : '.'));
    describe(ALLN, 'Status', keepOut ? 'Accepted; Needs review (used, but check the reason); or Excluded from quantitative analysis (kept here, never used in numbers).' : 'Accepted, or Needs review (used, but check the reason).');
    describe(ALLN, 'Reason', 'The exact reason for the status.');
    describe(ALLN, 'Original patient ID', 'The ID exactly as read from the file, before trimming. Removed when de-identifying.');
    describe(ALLN, 'Unit status', 'How the unit was handled: kept as the standard unit, converted or left out by your choice in the unit review; or, without the review, missing, unrecognised, not convertible, spelling guess, resolved by you, converted, same unit, as written, or no unit needed.');
    describe(ALLN, 'Censored', 'Yes with the qualifier when the result was reported as below or above a limit; such a value is not an exact number.');
    describe(ALLN, 'Conversion source', 'Where the conversion factor comes from, when the value was converted.');
    // lab names and unit choices (unit review, Dec 2026)
    const nameRows = [];
    if (res.nameReview || Object.keys(res.droppedLabs || {}).length) {
      const keptN = new Map();
      for (const r of res.recs) if (!r.calc) { const x = keptN.get(r.labOrig) || keptN.set(r.labOrig, { n: 0, lab: r.lab }).get(r.labOrig); x.n++; }
      for (const [nm, x] of keptN) nameRows.push([scrub(nm), x.n, 'Kept', x.lab]);
      for (const [nm, n] of Object.entries(res.droppedLabs || {})) nameRows.push([scrub(nm), n, 'Left out by your choice', '']);
      nameRows.sort((x, y) => (x[2] === y[2] ? y[1] - x[1] : x[2] === 'Kept' ? -1 : 1));
      T.push({ name: 'Lab names', head: ['Lab name in the export', 'Rows', 'Your choice', 'Lab in the output'], rows: nameRows, meta: { wrap: true } });
      describe('Lab names', 'Your choice', 'Kept, or left out by your choice in the lab name review. Rows of a left-out name are not saved; they are counted in the Review summary.');
    }
    if ((res.unitChoices || []).length) {
      T.push({ name: 'Unit choices', head: ['Lab', 'Unit', 'Spellings in the file (rows)', 'Rows', 'Your choice', 'Value read as', 'Conversion factor', 'Source of the factor'],
        rows: res.unitChoices.map((c) => [c.lab, c.unit, c.spellings.map((x) => `${x.text} (${x.rows})`).join('; '), c.rows, c.actionText + (c.guess ? ` (spelling guess for ${c.guess})` : ''), c.readAs ? c.readAs + (c.action === 'convert' ? ` → ${c.to}` : '') : '', c.factor, c.source]), meta: { wrap: true } });
      describe('Unit choices', 'Your choice', 'What you chose for this unit before cleaning: kept as the standard unit (the number is not changed), converted (the number is multiplied by the factor), or left out.');
      describe('Unit choices', 'Source of the factor', 'Where the conversion factor comes from. TAL only offers a conversion that has a listed source.');
    }
    T.push({ name: 'Conversion factors', head: ['Lab', 'Standard unit (or kind of unit)', 'From unit', 'Factor', 'Example', 'Source'], rows: conversionTable().map((r) => [r.lab, r.std, r.from, r.factor, r.example, r.src]), meta: { wrap: true } });
    describe('Conversion factors', 'Source', 'Where each factor comes from. A factor with no listed source is never offered. Mass is never converted to an amount (mmol) without a listed factor, because that needs a molar mass.');
    // review summary and provenance
    const S = res.summary || { counts: {}, labels: {} };
    const hasChoice = (res.unitChoices || []).length > 0;
    const sumRows = REVIEW_KEYS.filter((k) => !k.choice || hasChoice).map((k) => [k.label, S.counts[k.key] ?? 0]);
    if (S.nameOut || res.nameReview) sumRows.splice(1, 0, ['Rows left out by lab name (your choice; not in the counts below)', S.nameOut || 0]);
    sumRows.unshift(['Rows with a blank value, removed first (not in the counts below)', res.blankVal || 0]);
    if (!keepOut) sumRows.push(['Rows saved', kept.filter((r) => !r.calc).length + ' (left-out rows are counted above but not saved)']);
    if (res.mode !== 'none') {
      const nb = res.wide.length - res.wide.filter((w) => res.labs.some((l) => hasVal(w.cells[l]))).length;
      sumRows.push([`Anchor rows with no value in the window${keepBlank ? '' : ' (not saved; see MRN coverage)'}`, nb]);
    }
    T.push({ name: 'Review summary', head: ['Count', 'Rows'], rows: [...sumRows, ['ID groups needing attention', S.idGroups ?? 0], ...(res.idAttn || []).map((g) => ['  ' + g.why, res.deid ? `${g.count || g.ids.length} (IDs hidden when de-identifying)` : `${g.count || g.ids.length}: ${g.ids.slice(0, 20).join(', ')}${(g.count || g.ids.length) > 20 ? ', …' : ''}`])], meta: { wrap: true, width: 80 } });
    describe('Review summary', 'Rows', keepOut ? 'How many rows fall in each group. The All rows cleaned sheet has the Status and Reason for every row, so you can filter to any group.' : 'How many rows fall in each group, including rows that were left out. Only kept rows are saved.');
    const prov = [['Software', ENGINE_VERSION], ['Run on', o.date || ''], ['Plausibility limits on', res.plaus ? 'Yes' : 'Only limits you typed']];
    for (const [l, r] of Object.entries(res.rangeUsed || {})) if (res.plaus || r.own) prov.push(['Plausibility limit: ' + l, `${r.lo ?? ''} to ${r.hi ?? ''} ${r.unit || ''} (source: ${r.src || 'built-in'})`]);
    prov.push(['Results like <0.2', { keep: 'kept as the number at the limit, with the qualifier', half: '"<" set to half the limit, ">" kept at the limit', exclude: 'left out' }[res.cens]]);
    prov.push(['Means and medians with censored values', res.censAgg === 'asset' ? 'computed by substitution at the reported limit' + (res.cens === 'half' ? ' ("<" at half the limit)' : '') : 'not computed (no substitution method chosen)']);
    for (const f of res.unitFixList || []) prov.push(['Unit resolved by you', `${f.lab}: ${f.from ? '"' + f.from + '"' : '(blank)'} read as ${f.unit || 'no unit'}; reason: ${f.reason || '(none, so not used)'}`]);
    for (const c of res.unitChoices || []) prov.push(['Unit choice', `${c.lab}: ${c.unit} (${c.rows} rows) ${c.actionText}${c.factor ? `, ${c.factor}; source: ${c.source}` : c.action === 'default' ? ` as ${c.to || 'no unit'}` : ''}`]);
    for (const [nm, n] of Object.entries(res.droppedLabs || {})) prov.push(['Lab name left out', `${scrub(nm)} (${n} rows)`]);
    prov.push(['Left-out rows', keepOut ? 'saved, with Used = No' : 'not saved; counted in the Review summary']);
    const resolvedRows = res.recs.filter((r) => r.resolved);
    if (resolvedRows.length) prov.push(['Rows using a unit you resolved', resolvedRows.length]);
    for (const r of res.recs.filter((x) => x.restored)) prov.push(['Restored by you', `source row ${r.row} (${r.lab} ${parseValue(r.rawValue).num ?? ''}): ${scrub(r.restored.reason)}`]);
    for (const h of res.mapHistory || []) prov.push(['Lab name mapping', `${scrub(h.name)}: ${h.from || '(none)'} → ${h.to || '(none)'}${h.at ? ' on ' + h.at : ''}`]);
    if (res.mode !== 'none') {
      prov.push(['Anchor', res.mode === 'fixed' ? 'one fixed date' : 'per-patient dates from the anchor sheet'], ['Window', winText(res.defW) + (res.cal ? ', calendar days' : ', exact time')], ['Pick', PICK_TEXT[res.pickM]]);
      for (const l of res.labs) if (res.winOf(l) !== res.defW) prov.push(['Window for ' + l, winText(res.winOf(l))]);
      if (res.extra && Object.values(res.labAnalyte).includes('creat')) prov.push(['KDIGO baseline', `${res.kRule}; look-back ${res.kLook != null && res.kLook !== '' ? res.kLook + ' days' : "= the creatinine window's days before"}; values on or after the anchor day are follow-up only; follow-up to day ${res.extra.fu}`]);
    }
    prov.push(['Duplicates', res.mode === 'none' ? (res.dupOn ? 'exact repeats removed' : 'exact repeats kept') + (res.dayOn ? `; one result per day (${res.dayKeep})` : '') : 'repeats kept until matching, counted once']);
    prov.push(['De-identified', res.deid ? 'Yes' + (res.shift ? `, dates shifted up to ${res.shiftMax} days` : '') : 'No']);
    T.push({ name: 'Provenance', head: ['Item', 'Detail'], rows: prov, meta: { wrap: true, width: 100 } });
    if (o.methods) T.push({ name: 'Methods text', head: ['Paragraph for your methods section (check and edit before use)'], rows: [[o.methods]], meta: { wrap: true, width: 110, noFilter: true } });
    T.push({ name: 'Data dictionary', head: ['Sheet', 'Column', 'What it means'], rows: dict, meta: { wrap: true } });
    T.push({ name: 'Rules log', head: ['What was done'], rows: res.log.map((x) => [x]), meta: { wrap: true, width: 120 } });
    return T;
  }

  const api = { run, reviewRows, REVIEW_KEYS, unitGroup, convInfo, CONV_SRC, windowCoverage, plausRows, prefixFactor, conversionTable, ENGINE_VERSION, ST_OK, ST_REV, ST_EX, idClashes, windowTester, winText, resolveUnit, unitKey, SRC_NOTE: 'Ranges marked judgement are wide limits meant to catch errors, not clinical cut-offs.', tables, coverage, methodsText, scrubText, egfr2021, parseDate, detectDateOrder, parseValue, normUnit, parseRange, detectAnalyte, specimenOf, guessHeaderRow, guessColumns, normMrn, fmtDate, msToSerial, serialToMs, ANALYTES, DAY, EGFR_NAME };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LabEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
