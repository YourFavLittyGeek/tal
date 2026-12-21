/* Category harmonizer engine: profiles a column, guesses what it holds, and maps every distinct value
   to a clean category with a reason. Built-in rules for smoking, race, ethnicity, sex, yes/no and alcohol;
   any other column is grouped by spelling (case, spacing, accents, word order and close typos).
   Pure functions, no DOM, no storage. */
(function (root) {
  const H = {};

  /* ---------- text helpers ---------- */
  H.norm = (v) => String(v == null ? '' : v).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[’'`´]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9<>+]+/g, ' ').replace(/\s+/g, ' ').trim();
  H.fingerprint = (v) => [...new Set(H.norm(v).split(' ').filter(Boolean))].sort().join(' ');
  H.clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  // optimal string alignment distance (edit distance that also counts one swap of neighbours as one edit)
  H.dist = (a, b, cap = 99) => {
    if (a === b) return 0;
    const n = a.length, m = b.length; if (Math.abs(n - m) > cap) return cap + 1;
    let p2 = null, p1 = Array.from({ length: m + 1 }, (_, j) => j);
    for (let i = 1; i <= n; i++) {
      const c = [i]; let rowMin = i;
      for (let j = 1; j <= m; j++) {
        let v = Math.min(p1[j] + 1, c[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        c.push(v); if (v < rowMin) rowMin = v;
      }
      if (rowMin > cap) return cap + 1;
      p2 = p1; p1 = c;
    }
    return p1[m];
  };
  // Tool 9 H1 (Dec 2026): words that differ by a meaning-changing part (hyper/hypo, pre/post, ab-, non-...) are never "close spellings".
  const OPP = [['hyper', 'hypo'], ['pre', 'post'], ['ante', 'post'], ['intra', 'extra'], ['inter', 'intra'], ['brady', 'tachy'], ['micro', 'macro'], ['over', 'under'], ['high', 'low'], ['increas', 'decreas'], ['positiv', 'negativ'], ['left', 'right'], ['uni', 'bi'], ['in', 'out'], ['up', 'down'], ['max', 'min']];
  const NEG = ['non', 'un', 'ab', 'anti', 'dis', 'in', 'im', 'ir', 'not', 'no'];
  H.opposite = (a, b) => {
    a = String(a || '').toLowerCase().replace(/[\s\-_]/g, ''); b = String(b || '').toLowerCase().replace(/[\s\-_]/g, ''); if (!a || !b || a === b) return false;
    for (const [p, q] of OPP) for (const [x, y, u, v] of [[a, b, p, q], [a, b, q, p]]) { let k = x.indexOf(u); while (k >= 0) { if (y.slice(k, k + v.length) === v) return true; k = x.indexOf(u, k + 1); } }
    const [L, S] = a.length > b.length ? [a, b] : [b, a];
    for (const n of NEG) { let k = L.indexOf(n); while (k >= 0) { if (L.slice(0, k) + L.slice(k + n.length) === S) return true; k = L.indexOf(n, k + 1); } }
    return false;
  };
  const tdist = (a, b, cap) => (H.opposite(a, b) ? (cap == null ? 99 : cap + 1) : H.dist(a, b, cap));
  H.sim = (a, b) => { const L = Math.max(a.length, b.length); return L ? 1 - H.dist(a, b) / L : 1; };
  // how many typos a word of this length may carry and still count as the same word
  const allow = (len, level) => { if (level === 'off') return 0; const loose = level === 'loose'; if (len <= 3) return 0; if (len <= 5) return loose ? 1 : len === 5 ? 1 : 0; if (len <= 8) return loose ? 2 : 1; return 2; };
  const isNum = (s) => /^[-+]?\d+(\.\d+)?$/.test(s);
  const isSpace = (c) => c != null && String(c).length > 0 && !String(c).trim();
  const isDateish = (s) => /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}( \d{1,2}:\d{2}.*)?$/.test(s);

  /* ---------- missing and "not stated" ---------- */
  // true blanks: nothing was recorded
  const BLANK = /^(|na|n a|nan|null|nil|none recorded|missing|not available|not recorded|no data|blank|empty|n d|nd|x{2,}|0 0)$/;
  const BLANK_RAW = /^\s*([.\-–—_?*#]+|#n\/a|n\/a|\(blank\)|\(null\))\s*$/i;
  // asked or expected but not given: keep as its own category by default
  const NOTSTATED = /\b(unknown|unkn?|unk|not known|declin\w*|refus\w*|prefer(s|red)? not|chose not|choose not|not disclosed|did not (say|answer|disclose|specify)|didnt (say|answer)|not (stated|reported|specified|asked|assessed|obtained|documented|provided|answered|given|done|tested|evaluated|measured|performed|collected|entered|captured)|never (asked|assessed)|no (answer|response)|unable to (obtain|determine|assess|answer)|patient (declined|refused)|not applicable|unavailable|undetermined|indeterminate|unspecified)\b/;
  const SENTINEL = /^-?(9{2,5}|7{2,3}|8{2,3})$/;

  /* ---------- built-in kinds ---------- */
  // rules run in order on the normalised text; a matched span is removed before later rules look,
  // so "american indian" is never read again as "indian", and "non smoker" never as "smoker".
  const SHORT_NOT = new Set(['no', 'not', 'non', 'none', 'nil', 'yes', 'neg', 'pos', 'na', 'nk', 'unk']);
  const R = (cat, re, note, fallback) => ({ cat, re: new RegExp(re, 'g'), note, fallback });
  const KINDS = {};
  KINDS.smoking = {
    label: 'Smoking status', col: /smok|tobacco|cig|nicotin/i, unknown: 'Unknown',
    cats: ['Never', 'Former', 'Current', 'Unknown'],
    exact: { y: 'Current', yes: 'Current', n: 'Never', no: 'Never', '0': null, '1': null },
    rules: [
      R('Former', '\\b(former|formerly|ex|ex smoker|exsmoker|quit\\w*|stopp?ed|past|previous\\w*|prior|remote|used to|no longer|reformed|abstinent since|gave up)\\b'),
      R('Current', '\\b(vap\\w*|e ?cig\\w*|cigar|cigars|pipe|chew\\w*|smokeless|dip|snuff|hookah|shisha)\\b', 'vaping, cigars, pipes and smokeless tobacco count as current tobacco use'),
      R('Current', '\\b(current\\w*|every ?day|some ?days|daily|ppd|packs? (a|per) day|cigs?|cigarettes?( (a|per) day)?|occasional\\w*|light smoker|heavy smoker|social smoker)\\b'),
      R('Never', '\\b(passive|second ?hand|secondhand)\\b', 'passive or second-hand exposure counts as never smoked'),
      R('Never', '\\b(never|non|nonsmoker|non smoker|nonsmoking|no|none|denies|denied|deny|does not smoke|doesnt smoke|not a smoker|no tobacco|lifetime (non|ab)\\w*|abstain\\w*)\\b'),
      R('Current', '\\b(smoker|smokes|smoking|tobacco use|tobacco user|positive|active)\\b', '', true),
    ],
  };
  KINDS.alcohol = {
    label: 'Alcohol use', col: /alcohol|etoh|drink|ethanol/i, unknown: 'Unknown',
    cats: ['Never', 'Former', 'Current', 'Unknown'],
    exact: { y: 'Current', yes: 'Current', n: 'Never', no: 'Never' },
    rules: [
      R('Former', '\\b(former|formerly|ex|quit\\w*|stopp?ed|past|previous\\w*|sober|recovering|in recovery|no longer)\\b'),
      R('Current', '\\b(current\\w*|social\\w*|occasional\\w*|rare\\w*|daily|weekly|monthly|drinks?|beers?|wines?|liquor|spirits|heavy|light|moderate|binge)\\b'),
      R('Never', '\\b(never|none|no|denies|denied|abstain\\w*|teetotal\\w*|non ?drinker|does not drink|doesnt drink|lifetime abstainer)\\b'),
      R('Current', '\\b(etoh use|alcohol use|use|uses|drinker|yes)\\b', '', true),
    ],
  };
  KINDS.sex = {
    label: 'Sex', col: /^(sex|gender|sex at birth|birth sex|patient sex|legal sex|sex assigned)/i, unknown: 'Unknown',
    cats: ['Female', 'Male', 'Other', 'Unknown'],
    exact: { f: 'Female', fe: 'Female', fem: 'Female', w: 'Female', m: 'Male', ma: 'Male', u: 'Unknown', x: 'Other', o: 'Other' },
    rules: [
      R('Female', '\\b(female|females|woman|women|girl|feminine)\\b'),
      R('Male', '\\b(male|males|man|men|boy|masculine)\\b'),
      R('Other', '\\b(intersex|other|non ?binary|nonbinary|indeterminate sex|x)\\b'),
    ],
  };
  KINDS.yesno = {
    label: 'Yes / No', col: null, unknown: 'Unknown',
    cats: ['Yes', 'No', 'Unknown'],
    exact: { y: 'Yes', yes: 'Yes', true: 'Yes', t: 'Yes', '1': 'Yes', '+': 'Yes', pos: 'Yes', n: 'No', no: 'No', false: 'No', '0': 'No', neg: 'No', '-': 'No' },
    rules: [
      R('No', '\\b(no|not present|absent|negative|none|denies|denied|without|never|no history|no hx|false|ruled out)\\b'),
      R('Yes', '\\b(yes|present|positive|confirmed|known|history of|hx of|true|diagnosed|has)\\b'),
    ],
  };
  // Race and ethnicity: only the category terms of the federal standards are read. Nationality, country, language,
  // region and tribe are different things from race or ethnicity, so words such as "Mexican", "Irish", "Nigerian" or
  // "Chinese" are never turned into a race or ethnicity; they stay unsorted with that reason, for the study team to decide.
  const ORIGIN_WORDS = 'indian|chinese|japanese|korean|filipin[oa]|vietnamese|pakistani|bangladeshi|thai|cambodian|khmer|hmong|laotian|lao|taiwanese|nepali|nepalese|sri lankan|indonesian|malaysian|burmese|mongolian|bhutanese|singaporean|african|afro caribbean|nigerian|ethiopian|somali|ghanaian|kenyan|eritrean|sudanese|congolese|liberian|cameroonian|haitian|jamaican|west indian|caribbean|european|euro american|eastern european|anglo|irish|italian|german|polish|english|scottish|french|russian|ukrainian|greek|portuguese|dutch|swedish|norwegian|scandinavian|arab|arabic|arabian|egyptian|lebanese|iranian|persian|syrian|iraqi|palestinian|jordanian|turkish|israeli|moroccan|algerian|tunisian|libyan|saudi|yemeni|emirati|kuwaiti|armenian|assyrian|chaldean|kurdish|middle east|mexican|mexican american|puerto rican|cuban|dominican|salvadoran|guatemalan|honduran|nicaraguan|costa rican|panamanian|colombian|venezuelan|ecuadorian|peruvian|bolivian|chilean|argentin\\w*|uruguayan|paraguayan|central american|south american|latin american|spanish|chicano|chicana|hawaiian|samoan|guamanian|chamorro|tongan|fijian|marshallese|palauan|polynesian|micronesian|melanesian|alaskan|cherokee|navajo|sioux|lakota|apache|chippewa|ojibwe|choctaw|pueblo|inuit|yupik|aleut|first nations?|american|canadian|british|australian';
  const ORIGIN_RE = new RegExp(`\\b(${ORIGIN_WORDS})\\b`);
  H.originWord = (text) => { const m = ORIGIN_RE.exec(H.norm(text)); return m ? m[1] : null; };
  const ORIGIN_WHY = 'names a nationality, country, language, region or tribe; race and ethnicity are not inferred from it';
  KINDS.ethnicity = {
    label: 'Ethnicity', col: /ethnic|hispanic|latin/i, unknown: 'Unknown or not reported',
    cats: ['Hispanic or Latino', 'Not Hispanic or Latino', 'Unknown or not reported'],
    exact: { y: 'Hispanic or Latino', yes: 'Hispanic or Latino', h: 'Hispanic or Latino', n: 'Not Hispanic or Latino', no: 'Not Hispanic or Latino', nh: 'Not Hispanic or Latino' },
    rules: [
      R('Not Hispanic or Latino', '\\b(no[tn] ?hispanic( (or|and|nor|not) (latin[oaex]|latinx|latine))?( origin)?|nonhispanic|non ?latin[oaex]|not latin[oaex]|not of hispanic( or latin[oaex])? origin)\\b'),
      R('Hispanic or Latino', '\\b(hispanic|latin[oaex]|latinx|latine)\\b'),
      R('ORIGIN', `\\b(${ORIGIN_WORDS})\\b`, '', true),
    ],
  };
  // race: 1997 federal standard (OMB) by default; 2024 standard adds Hispanic or Latino and Middle Eastern or North African
  const RACE_RULES = [
    R('MULTI', '\\b(multi ?racial|multiple( races?)?|mixed( race)?|two or more( races)?|2 or more( races)?|more than one( race)?|bi ?racial)\\b'),
    R('American Indian or Alaska Native', '\\b(american indian|alaska native|native american|amerindian|aian|ai an)\\b'),
    R('Native Hawaiian or Other Pacific Islander', '\\b(native hawaiian|other pacific islander|pacific islander|nhpi|nh pi|nhopi)\\b'),
    R('MENA', '\\b(middle eastern|north african|mena)\\b'),
    R('HISP', '\\b(hispanic|latin[oaex]|latinx|latine)\\b'),
    R('Asian', '\\b(asian)\\b'),
    R('Black or African American', '\\b(black|african american|afro american)\\b'),
    R('White', '\\b(white|caucasian|caucasion)\\b'),
    R('Other', '\\b(other|some other race|another race|other race)\\b'),
    R('ORIGIN', `\\b(${ORIGIN_WORDS})\\b`, '', true),
  ];
  KINDS.race = {
    label: 'Race', col: /^race|race$|\brace\b|racial/i, unknown: 'Unknown or not reported',
    cats: ['American Indian or Alaska Native', 'Asian', 'Black or African American', 'Native Hawaiian or Other Pacific Islander', 'White', 'More than one race', 'Other', 'Unknown or not reported'],
    cats2024: ['American Indian or Alaska Native', 'Asian', 'Black or African American', 'Hispanic or Latino', 'Middle Eastern or North African', 'Native Hawaiian or Pacific Islander', 'White', 'More than one race or ethnicity', 'Other', 'Unknown or not reported'],
    exact: { w: 'White', b: 'Black or African American', aa: 'Black or African American', a: 'Asian', ai: 'American Indian or Alaska Native', pi: 'Native Hawaiian or Other Pacific Islander' },
    rules: RACE_RULES,
  };
  H.KINDS = KINDS;
  H.KIND_LIST = [['auto', 'Guess from the column'], ['smoking', 'Smoking status'], ['race', 'Race'], ['ethnicity', 'Ethnicity'], ['sex', 'Sex'], ['yesno', 'Yes / No'], ['alcohol', 'Alcohol use'], ['generic', 'Any other text: group spellings'], ['skip', 'Leave this column alone']];

  // vocabulary of each kind, for typo repair
  const vocab = {};
  for (const [k, K] of Object.entries(KINDS)) {
    const words = new Set();
    for (const r of K.rules) for (const w of r.re.source.replace(/\[[^\]]*\]/g, '').replace(/\\b|\\w\*|\\w|\?|\(|\)|\[|\]|\^|\$/g, ' ').split(/[|\s]+/)) if (/^[a-z]{4,}$/.test(w)) words.add(w);
    for (const c of K.cats) for (const w of H.norm(c).split(' ')) if (w.length >= 4) words.add(w);
    for (const w of ['unknown', 'declined', 'refused', 'reported', 'stated']) words.add(w);
    vocab[k] = [...words];
  }
  // fix words that are one or two letters off a known word of this kind
  H.repair = (s, kind, level = 'normal') => {
    const V = vocab[kind]; if (!V || level === 'off') return { text: s, fixed: [] };
    const fixed = [];
    const text = s.split(' ').map((w) => {
      if (w.length < 4 || isNum(w) || V.includes(w)) return w;
      let best = null, bd = 99; const a = allow(w.length, level);
      if (!a) return w;
      for (const v of V) { if (Math.abs(v.length - w.length) > a) continue; const d = tdist(w, v, a); if (d <= a && d < bd) { bd = d; best = v; } }
      if (best) { fixed.push(`${w} → ${best}`); return best; }
      return w;
    }).join(' ');
    return { text, fixed };
  };

  /* ---------- classify one value with a built-in kind ---------- */
  H.classify = (raw, kind, opt = {}) => {
    const K = KINDS[kind];
    const s0 = H.norm(raw);
    if (!s0 || BLANK.test(s0) || BLANK_RAW.test(String(raw))) return { to: null, how: 'blank', why: 'no value recorded' };
    if (opt.num9 && SENTINEL.test(s0)) return { to: null, how: 'blank', why: 'missing-value code' };
    if (K.exact && Object.prototype.hasOwnProperty.call(K.exact, s0)) { const to = K.exact[s0]; return to ? { to, how: 'rule', why: `"${s0}" is a standard code` } : { to: undefined, how: 'unmatched', why: 'number code: give it a label in the mapping' }; }
    if (isNum(s0) && kind !== 'yesno') return { to: undefined, how: 'unmatched', why: 'number code: give it a label in the mapping' };
    // shared fix H (Tool 9 H3): "not positive", "non-positive", "not yes" are negated Yes words. They are left unsorted
    // for the study team instead of being read as Yes ("not present" stays No through the No rule).
    if (kind === 'yesno' && /\b(not|non)[\s-]*(yes|positive|confirmed|known|true|diagnosed)\b/.test(s0)) return { to: undefined, how: 'unmatched', why: 'says "not" before a Yes word; sort it yourself' };
    let s = s0, why = 'built-in rule';
    let hits = scan(s, K);
    if (!hits.strong && !hits.unknown) {
      const fx = H.repair(s, kind, opt.fuzzy || 'normal');
      if (fx.fixed.length) { const h2 = scan(fx.text, K); if (h2.strong || h2.unknown) { s = fx.text; hits = h2; why = `typo fixed (${fx.fixed.join(', ')})`; } }
    }
    if (hits.note) why += `; ${hits.note}`;
    const origin = hits.cats.includes('ORIGIN');
    let cats = hits.cats.filter((c) => c !== 'ORIGIN');
    hits.src = s0;
    if (!cats.length && origin && !hits.unknown) return { to: undefined, how: 'origin', why: ORIGIN_WHY };
    if (kind === 'race') return raceResult(cats, hits, why, opt);
    cats = [...new Set(cats)];
    if (cats.length === 1) return { to: cats[0], how: why.startsWith('typo') ? 'typo' : 'rule', why };
    if (cats.length > 1) return { to: cats[0], how: 'check', why: `matches more than one category (${cats.join(', ')}); first one used` };
    if (hits.unknown) return { to: K.unknown, how: 'notstated', why: 'not stated, unknown or declined' };
    if (kind === 'ethnicity' && scan(s, KINDS.race).strong) return { to: undefined, how: 'unmatched', why: 'this is a race, not an ethnicity; map it yourself if your data dictionary says what it means' };
    return { to: undefined, how: 'unmatched', why: 'no rule matched' };
  };
  function scan(s, K) {
    const unknown = NOTSTATED.test(s);
    let t = ` ${s.replace(NOTSTATED, ' ')} `; const cats = []; let note = '', strong = false;
    for (const r of K.rules) {
      if (r.fallback && cats.length) continue;
      r.re.lastIndex = 0;
      if (r.re.test(t)) { cats.push(r.cat); if (!r.fallback) strong = true; if (r.note && !note) note = r.note; r.re.lastIndex = 0; t = t.replace(r.re, ' '); }
    }
    return { cats, unknown, note, strong };
  }
  function raceResult(cats, hits, why, opt) {
    const std = opt.raceStd === '2024' ? '2024' : '1997';
    let set = new Set(cats);
    const multiWord = set.delete('MULTI');
    const hisp = set.delete('HISP'), mena = set.delete('MENA');
    if (std === '2024') { if (hisp) set.add('Hispanic or Latino'); if (mena) set.add('Middle Eastern or North African'); if (set.has('Native Hawaiian or Other Pacific Islander')) { set.delete('Native Hawaiian or Other Pacific Islander'); set.add('Native Hawaiian or Pacific Islander'); } }
    else if (mena) set.add('White');
    if (set.size > 1) set.delete('Other');
    const multiLabel = std === '2024' ? 'More than one race or ethnicity' : 'More than one race';
    if (set.size > 1) {
      const list = [...set].sort();
      if (opt.multi === 'list') return { to: list.join('; '), how: 'multi', why: `several groups named: ${list.join(', ')}`, parts: list };
      return { to: multiLabel, how: 'multi', why: `several groups named: ${list.join(', ')}`, parts: list };
    }
    if (set.size === 1) { const c = [...set][0]; return { to: c, how: why.startsWith('typo') ? 'typo' : 'rule', why: why + (std === '1997' && mena && c === 'White' ? '; Middle Eastern and North African are White in the 1997 standard' : ''), parts: [c] }; }
    if (multiWord) return { to: multiLabel, how: 'multi', why: 'says more than one race', parts: [] };
    if (hisp) return { to: 'Unknown or not reported', how: 'check', why: 'Hispanic or Latino is an ethnicity in the 1997 standard, so the race is not given; use the 2024 standard to keep it as a group', parts: [] };
    if (hits.unknown) return { to: 'Unknown or not reported', how: 'notstated', why: 'not stated, unknown or declined', parts: [] };
    return { to: undefined, how: 'unmatched', why: 'no rule matched', parts: [] };
  }

  /* ---------- guess what a column holds ---------- */
  H.detect = (name, values) => {
    // values: Map raw -> count
    const keys = [...values.keys()];
    const real = keys.filter((k) => { const n = H.norm(k); return n && !BLANK.test(n) && !BLANK_RAW.test(k) && !NOTSTATED.test(n); });
    const total = real.reduce((a, k) => a + values.get(k), 0) || 1;
    const nameHit = Object.entries(KINDS).find(([, K]) => K.col && K.col.test(String(name || '')));
    if (nameHit) return { kind: nameHit[0], why: `column name "${name}"` };
    if (!real.length) return { kind: 'generic', why: 'only blanks or not-stated entries' };
    const numShare = real.filter((k) => isNum(H.norm(k).replace(/ /g, ''))).reduce((a, k) => a + values.get(k), 0) / total;
    const dateShare = real.filter((k) => isDateish(String(k).trim())).reduce((a, k) => a + values.get(k), 0) / total;
    if (dateShare > 0.8) return { kind: 'skip', why: 'looks like dates' };
    if (numShare > 0.8 && real.length > 3) return { kind: 'skip', why: 'looks like numbers' };
    // try each kind on the values; take the one that explains most rows
    let best = null;
    if (real.length <= 2000) for (const k of ['yesno', 'sex', 'smoking', 'ethnicity', 'race', 'alcohol']) {
      let hit = 0; for (const v of real) { const r = H.classify(v, k, {}); if (r.to !== undefined && r.how !== 'check') hit += values.get(v); }
      const share = hit / total;
      if (!best || share > best.share) best = { kind: k, share };
    }
    if (best && best.share >= 0.85 && real.length <= 40) return { kind: best.kind, why: `${Math.round(best.share * 100)}% of the values fit` };
    if (real.length > 200 && real.length > 0.5 * total) return { kind: 'skip', why: 'almost every row is different (free text or IDs)' };
    return { kind: 'generic', why: 'no built-in rules fit; spellings will be grouped' };
  };

  /* ---------- group spellings of any column ---------- */
  // two values that differ only in a short word (A vs B, II vs III, 1 vs 2) are different things, not typos
  const ROMAN = /^(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/;
  const shortDiff = (a, b) => {
    const ta = a.split(' '), tb = b.split(' '); const ca = new Map(); for (const t of ta) ca.set(t, (ca.get(t) || 0) + 1);
    const onlyB = []; for (const t of tb) { const n = ca.get(t) || 0; if (n) ca.set(t, n - 1); else onlyB.push(t); }
    const onlyA = []; for (const [t, n] of ca) for (let i = 0; i < n; i++) onlyA.push(t);
    return [...onlyA, ...onlyB].some((t) => t.length <= 2 || ROMAN.test(t));
  };
  const CAPS = (x) => (/[a-z]/.test(x) && /[A-Z]/.test(x) ? 2 : /[a-z]/.test(x) ? 1 : 0);
  H.cluster = (values, opt = {}) => {
    // values: Map raw -> count (non-missing only). Returns Map raw -> {to, how, why}
    const level = opt.fuzzy || 'normal';
    const groups = new Map(); // fingerprint -> {members: Map raw->n, n}
    for (const [raw, n] of values) {
      const fp = H.fingerprint(raw); const g = groups.get(fp) || { fp, members: new Map(), n: 0 };
      g.members.set(raw, (g.members.get(raw) || 0) + n); g.n += n; groups.set(fp, g);
    }
    const list = [...groups.values()].sort((a, b) => b.n - a.n || a.fp.localeCompare(b.fp));
    const parent = new Map();
    if (level !== 'off') {
      const heads = [];
      for (const g of list) {
        let home = null, hd = 99;
        if (!isNum(g.fp.replace(/ /g, '')) && g.fp.length >= 4) {
          const squash = g.fp.replace(/ /g, '');
          for (const h of heads) {
            const hs = h.fp.replace(/ /g, '');
            const a = allow(Math.min(squash.length, hs.length), level); if (!a) continue;
            if (Math.abs(hs.length - squash.length) > a) continue;
            if (/\d/.test(squash) || /\d/.test(hs)) { if (squash.replace(/\D/g, '') !== hs.replace(/\D/g, '')) continue; }
            if (shortDiff(g.fp, h.fp)) continue;
            const d = tdist(squash, hs, a);
            if (d <= a && d < hd) { hd = d; home = h; }
          }
        }
        if (home) parent.set(g, home); else heads.push(g);
      }
    }
    const label = (g) => {
      const fam = [g, ...list.filter((x) => parent.get(x) === g)];
      const all = new Map(); for (const f of fam) for (const [r, n] of f.members) { const c = H.clean(r); all.set(c, (all.get(c) || 0) + n); }
      let lab = [...all].sort((a, b) => b[1] - a[1] || (CAPS(b[0]) - CAPS(a[0])) || (b[0].replace(/[^A-Z]/g, "").length - a[0].replace(/[^A-Z]/g, "").length) || b[0].length - a[0].length || a[0].localeCompare(b[0]))[0][0];
      if (opt.case === 'title') lab = lab.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
      else if (opt.case === 'lower') lab = lab.toLowerCase(); else if (opt.case === 'upper') lab = lab.toUpperCase();
      return lab;
    };
    const labels = new Map();
    const out = new Map();
    for (const g of list) {
      const head = parent.get(g) || g;
      if (!labels.has(head)) labels.set(head, label(head));
      const to = labels.get(head);
      for (const raw of g.members.keys()) {
        const same = H.clean(raw) === to;
        const typo = !same && (parent.get(g) || H.fingerprint(raw) !== H.fingerprint(to));
        const order = !same && !typo && H.norm(raw) !== H.norm(to);
        const how = same ? 'same' : typo ? 'typo' : order ? 'wordorder' : 'spelling';
        const why = same ? 'kept' : typo ? `close spelling of "${to}"` : order ? `same words as "${to}" in another order` : 'same text once case, spacing, punctuation and accents are ignored';
        out.set(raw, { to, how, why });
      }
    }
    return out;
  };

  /* ---------- whole column ---------- */
  // returns { kind, kindWhy, rows: [{raw, n, to, how, why}], profile }

  /* ---------- templates: a list of categories, each with the spellings it takes ---------- */
  // {kind:'tal-harmonizer-template', version:1, name, base (built-in rules or null), std, cats:[{name, from:[built-in names], words:[spellings]}], rest, several, severalLabel}
  const PRE = [
    ['smoking', 'Smoking: Never, Former, Current', 'smoking'], ['smoking-ever', 'Smoking: Never, Ever', 'smoking'],
    ['race-1997', 'Race: 1997 federal standard', 'race'], ['race-2024', 'Race: 2024 federal standard', 'race'],
    ['ethnicity', 'Ethnicity: Hispanic or not', 'ethnicity'], ['sex', 'Sex', 'sex'], ['yesno', 'Yes / No', 'yesno'], ['alcohol', 'Alcohol use', 'alcohol'],
    ['generic', 'Any column: group spellings', null], ['skip', 'Leave this column alone', 'skip']];
  H.PREMADE = PRE.map(([id, name]) => [id, name]);
  H.premade = (id) => {
    const p = PRE.find((x) => x[0] === id); if (!p) return null;
    const [, name, base] = p;
    const t = { kind: 'tal-harmonizer-template', version: 1, id, name, base, cats: [], rest: '', several: '', severalLabel: '' };
    if (base === 'skip') return t;
    if (!base) { t.rest = 'group'; t.cats = [{ name: 'Unknown', from: ['Unknown'], words: [] }]; return t; }
    if (base === 'race') t.std = id === 'race-2024' ? '2024' : '1997';
    const cats = base === 'race' && t.std === '2024' ? KINDS.race.cats2024 : KINDS[base].cats;
    t.cats = cats.map((c) => ({ name: c, from: [c], words: [] }));
    if (id === 'smoking-ever') t.cats = [{ name: 'Never', from: ['Never'], words: [] }, { name: 'Ever', from: ['Former', 'Current'], words: [] }, { name: 'Unknown', from: ['Unknown'], words: [] }];
    return t;
  };
  // tidy a template that came from a file or an editor: merge categories with the same name
  H.tidyTemplate = (t0) => {
    const t = { kind: 'tal-harmonizer-template', version: 1, name: String(t0.name || 'My template').slice(0, 80), base: t0.base || null, cats: [], rest: t0.rest || '', several: t0.several || '', severalLabel: String(t0.severalLabel || '') };
    if (t0.id) t.id = String(t0.id); if (t0.std) t.std = String(t0.std); if (t0.edited) t.edited = true;
    if (t.base && !KINDS[t.base] && t.base !== 'skip') t.base = null;
    const by = new Map();
    for (const c of (Array.isArray(t0.cats) ? t0.cats : [])) {
      const name = String(c && c.name != null ? c.name : '').trim(); if (!name) continue;
      const k = name.toLowerCase(); if (!by.has(k)) { by.set(k, { name, from: [], words: [] }); t.cats.push(by.get(k)); }
      const tgt = by.get(k);
      for (const f of [].concat(c.from || [])) if (f && !tgt.from.includes(String(f))) tgt.from.push(String(f));
      for (const w of [].concat(c.words || [])) { const x = String(w).trim(); if (x && !tgt.words.some((y) => H.norm(y) === H.norm(x))) tgt.words.push(x); }
    }
    return t;
  };
  H.templateFromText = (text) => {
    const j = JSON.parse(String(text || ''));
    const list = Array.isArray(j) ? j : j && Array.isArray(j.templates) ? j.templates : [j];
    const out = list.filter((x) => x && Array.isArray(x.cats)).map(H.tidyTemplate);
    if (!out.length) throw new Error('This file has no template in it.');
    return out;
  };
  H.templateToJson = (t) => JSON.stringify({ ...H.tidyTemplate(t), note: 'A TAL harmonizer template: category names and the spellings each one takes. Check that no spelling identifies a person before sharing this file.' }, null, 1);
  // compile the spellings of a template once per column
  const compileWords = (t, withNames) => {
    const list = [];
    for (const c of t.cats) {
      const ws = [...c.words]; if (withNames) ws.push(c.name);
      for (const w of ws) { const n = H.norm(w); if (n) list.push({ cat: c.name, n, fp: H.fingerprint(w), toks: n.split(' '), re: new RegExp(`(^| )${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`) }); }
    }
    return list;
  };
  const tplHit = (nk, words, fuzzy) => {
    if (!nk || !words.length) return null;
    const fp = H.fingerprint(nk); const hits = new Map(); // cat -> {score, w}
    const add = (cat, score, w, how) => { const h = hits.get(cat); if (!h || score > h.score) hits.set(cat, { score, w, how }); };
    for (const w of words) {
      if (w.n === nk || w.fp === fp) { add(w.cat, 1000 + w.n.length, w.n, 'same'); continue; }
      if (w.re.test(nk)) { add(w.cat, 100 + w.n.length, w.n, 'word'); continue; }
      if (/\d/.test(nk) || /\d/.test(w.n)) continue;
      const a = allow(Math.min(nk.length, w.n.length), fuzzy || 'normal');
      if (a && Math.abs(nk.length - w.n.length) <= a && tdist(nk, w.n, a + 1) <= a) add(w.cat, 50 + w.n.length, w.n, 'typo');
    }
    if (!hits.size) return null;
    const ranked = [...hits].sort((x, y) => y[1].score - x[1].score);
    return { ranked, best: ranked[0] };
  };

  const kindToPremade = (kind, opt) => kind === 'smoking' ? (opt.smk === 'ever' ? 'smoking-ever' : 'smoking') : kind === 'race' ? (opt.raceStd === '2024' ? 'race-2024' : 'race-1997') : kind;
  H.column = (name, cells, opt = {}) => {
    const values = new Map(); let empty = 0;
    for (const c of cells) { if (c == null || String(c).trim() === '') { empty++; continue; } const k = H.clean(c); values.set(k, (values.get(k) || 0) + 1); }
    let det, tpl;
    if (opt.tpl && Array.isArray(opt.tpl.cats)) { tpl = H.tidyTemplate(opt.tpl); det = { kind: tpl.base || 'generic', why: `template "${tpl.name}"` }; }
    else {
      det = opt.kind && opt.kind !== 'auto' ? { kind: opt.kind, why: 'you chose it' } : H.detect(name, values);
      tpl = H.premade(kindToPremade(det.kind, opt)) || H.premade('generic');
      if (opt.kind === 'auto' || !opt.kind) det.why = `${det.why}; using the "${tpl.name}" template`;
    }
    const kind = tpl.base || 'generic';
    const co = { ...opt };
    if (kind === 'race') co.raceStd = tpl.std || opt.raceStd || '1997';
    if (tpl.several === 'list') co.multi = 'list'; else if (tpl.several === 'label') co.multi = 'more';
    const userMap = opt.map || new Map(); // norm(from) -> to ('' = blank)
    const words = kind === 'skip' ? [] : compileWords(tpl, !tpl.base);
    // built-in names -> template category names
    const ren = new Map(); for (const c of tpl.cats) for (const f of c.from || []) ren.set(String(f).toLowerCase(), c.name);
    const rename = (to) => { if (to == null) return to; const k = String(to).toLowerCase(); return ren.has(k) ? ren.get(k) : undefined; };
    const rows = [];
    const rest = new Map(); // values no category took
    for (const [raw, n] of values) {
      const nk = H.norm(raw);
      if (userMap.has(nk)) { const to = userMap.get(nk); rows.push({ raw, n, to: to === '' ? null : to, how: 'yours', why: 'your mapping' }); continue; }
      if (kind === 'skip') { const blank = opt.blanks !== false && (BLANK.test(nk) || BLANK_RAW.test(raw) || (opt.num9 && SENTINEL.test(nk))); rows.push({ raw, n, to: blank ? null : raw, how: blank ? 'blank' : 'same', why: blank ? 'missing-value code' : 'left as is' }); continue; }
      if (!nk || BLANK.test(nk) || BLANK_RAW.test(raw) || (opt.num9 && SENTINEL.test(nk))) { rows.push({ raw, n, to: null, how: 'blank', why: opt.num9 && SENTINEL.test(nk) ? 'missing-value code' : 'no value recorded' }); continue; }
      // spellings in the template come first
      const th = tplHit(nk, words, opt.fuzzy);
      if (th) {
        const cats = [...new Set(th.ranked.filter((x) => x[1].score >= 100 || x === th.ranked[0]).map((x) => x[0]))];
        const w = th.best[1]; const by = w.how === 'same' ? `is "${w.w}"` : w.how === 'word' ? `contains "${w.w}"` : `close to "${w.w}" (typo)`;
        if (cats.length > 1 && (tpl.several === 'label' || tpl.several === 'list')) { rows.push({ raw, n, to: tpl.several === 'list' ? cats.join('; ') : (tpl.severalLabel || 'More than one'), how: 'multi', why: `fits ${cats.join(' and ')}`, parts: cats }); continue; }
        if (th.best[0] === rename('Unknown') && kind === 'generic' && (NOTSTATED.test(nk) || w.how !== 'typo')) { rows.push({ raw, n, to: th.best[0], how: 'notstated', why: 'not stated, unknown or declined' }); continue; }
        rows.push({ raw, n, to: th.best[0], how: 'template', why: `${by} in ${th.best[0]}${cats.length > 1 ? `; also fits ${cats.slice(1).join(', ')}` : ''}` }); continue;
      }
      if (opt.kw && opt.kw.length) { const hit = opt.kw.find(([, ws]) => ws.some((x) => new RegExp(`(^|[^a-z0-9])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(nk))); if (hit) { rows.push({ raw, n, to: hit[0], how: 'yours', why: 'your keyword rule' }); continue; } }
      if (NOTSTATED.test(nk) && kind === 'generic') { const to = rename('Unknown'); rows.push({ raw, n, to: to === undefined ? 'Unknown' : to, how: 'notstated', why: 'not stated, unknown or declined' }); continue; }
      if (kind === 'generic') { rest.set(raw, n); continue; }
      const r = H.classify(raw, kind, co);
      if (r.to === undefined) { rest.set(raw, n); continue; }
      let to = r.to, parts = r.parts, why = r.why;
      if (to != null) {
        if (parts && parts.length && /; /.test(to)) { parts = parts.map((x) => rename(x) || x); to = [...new Set(parts)].join('; '); }
        else { const t2 = rename(to); if (t2 === undefined) { rest.set(raw, n); continue; } if (t2 !== to) why += `; "${to}" is called "${t2}" in this template`; to = t2; if (parts) parts = parts.map((x) => rename(x) || x); }
      }
      rows.push({ raw, n, to, how: r.how, why, parts });
    }
    // values no category took
    let fuzzyNote = '';
    const restMode = tpl.rest || (kind === 'generic' ? 'group' : '');
    if (rest.size) {
      if (restMode === 'group') {
        if (rest.size > 3000 && (opt.fuzzy || 'normal') !== 'off') fuzzyNote = 'too many different values to compare spellings; only case, spacing, accents and word order were matched';
        const cl = H.cluster(rest, fuzzyNote ? { ...opt, fuzzy: 'off' } : opt);
        for (const [raw, n] of rest) { const c = cl.get(raw); rows.push({ raw, n, to: c.to, how: c.how, why: (kind === 'generic' ? '' : 'not in the template; ') + c.why }); }
      } else {
        for (const [raw, n] of rest) {
          const why = kind === 'generic' || !words.length ? 'fits no category in the template' : 'fits no category in the template';
          if (restMode === 'keep') rows.push({ raw, n, to: raw, how: 'rest', why: `${why}; kept as written` });
          else if (restMode === 'Other') rows.push({ raw, n, to: 'Other', how: 'rest', why: `${why}; called Other` });
          else if (restMode === 'blank') rows.push({ raw, n, to: null, how: 'rest', why: `${why}; made blank` });
          else { const nk = H.norm(raw); rows.push({ raw, n, to: undefined, how: 'unmatched', why: isNum(nk) ? 'number code: add it to a category in the template, or type what it becomes' : 'fits no category: add it to the template, or type what it becomes' }); }
        }
      }
    }
    // not stated: category or blank
    for (const r of rows) if (r.how === 'notstated' && opt.unk === 'blank') { r.to = null; r.why += '; made blank'; }
    // rare groups into Other
    if (opt.minn > 0 && kind === 'generic') {
      const tot = new Map(); for (const r of rows) if (r.to != null) tot.set(r.to, (tot.get(r.to) || 0) + r.n);
      const named = new Set(tpl.cats.map((c) => c.name));
      for (const r of rows) if (r.to != null && r.how !== 'yours' && r.how !== 'notstated' && !named.has(r.to) && tot.get(r.to) < opt.minn) { r.why = `fewer than ${opt.minn} rows; grouped as Other (was "${r.to}")`; r.to = 'Other'; r.how = 'rare'; }
    }
    // smoking ever/never (old setting)
    if (kind === 'smoking' && opt.smk === 'ever' && !opt.tpl) for (const r of rows) if (r.to === 'Former' || r.to === 'Current') { r.why += `; ${r.to} counted as Ever`; r.to = 'Ever'; }
    // letter case for spelling groups
    if (opt.case) for (const r of rows) if ((r.how === 'spelling' || r.how === 'typo' || r.how === 'same') && kind === 'generic' && typeof r.to === 'string') r.to = opt.case === 'lower' ? r.to.toLowerCase() : opt.case === 'upper' ? r.to.toUpperCase() : r.to.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a1, c) => a1 + c.toUpperCase());
    rows.sort((a, b) => b.n - a.n || (a.raw < b.raw ? -1 : a.raw > b.raw ? 1 : 0));
    const nRows = cells.length;
    const after = new Set(rows.filter((r) => r.to != null && r.to !== undefined).map((r) => r.to));
    const sum = (f) => rows.filter(f).reduce((a, r) => a + r.n, 0);
    const profile = {
      rows: nRows, empty, blankCodes: sum((r) => r.how === 'blank'), notStated: sum((r) => r.how === 'notstated'),
      distinctBefore: values.size, distinctAfter: after.size, unmatched: sum((r) => r.to === undefined || r.how === 'rest'), unmatchedValues: rows.filter((r) => r.to === undefined || r.how === 'rest').length,
      changed: sum((r) => r.to !== undefined && r.to !== r.raw),
    };
    const cats = tpl.cats.map((c) => c.name);
    if (kind !== 'skip') { const have = new Set(cats); for (const c of after) if (!have.has(c) && have.size < 400) { have.add(c); cats.push(c); } }
    return { kind, kindWhy: det.why + (fuzzyNote ? `; ${fuzzyNote}` : ''), tpl, rows, profile, cats };
  };
  H.mapToJson = (list) => JSON.stringify({ kind: 'tal-harmonizer-mapping', version: 1, note: 'Each row maps a value as written to the category it should become. Check that no value here identifies a person before sharing this file.', rows: list.map((r) => ({ column: r.col || '*', from: r.from, to: r.to })) }, null, 1);
  H.mapFromText = (text) => {
    const t = String(text || '').trim(); if (!t) return [];
    if (t.startsWith('{') || t.startsWith('[')) {
      const j = JSON.parse(t); const rows = Array.isArray(j) ? j : j.rows;
      if (!Array.isArray(rows)) throw new Error('This file has no mapping rows.');
      return rows.filter((r) => r && r.from != null).map((r) => ({ col: String(r.column || r.col || '*'), from: String(r.from), to: r.to == null ? '' : String(r.to) }));
    }
    // CSV or tab text: Column, From, To (header optional)
    const lines = t.split(/\r?\n/).filter((l) => l.trim());
    const split = (l) => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',' || ch === '\t' || ch === ';') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
    let rows = lines.map(split);
    if (rows.length && /column/i.test(rows[0][0]) && /from/i.test(rows[0][1] || '')) rows = rows.slice(1);
    return rows.filter((r) => r.length >= 2).map((r) => r.length >= 3 ? { col: r[0] || '*', from: r[1], to: r[2] } : { col: '*', from: r[0], to: r[1] });
  };

  /* ================= generic grouping: one flow for every column, no column types =================
     Each distinct spelling is put in a group: first the user's recipe, then missing and not-stated
     entries (one Missing group), then same words (case, spacing, accents, order), close typos and
     short forms. Number codes are never guessed: the user says what each one means.
     A library of standard names (smoking, race, sex...) only suggests names; the user accepts or ignores them. */
  const MISS = '\u0000missing';
  // how an entry reached its category. These are suggestions: they count as "to check" until the user confirms them.
  //   exact / same: the text is the category name; spelling: same text once case, spacing, punctuation and accents are ignored;
  //   recipe: the user put it there; range: a number or date inside the range. All of those are deterministic.
  const CHECK = new Set(['typo', 'abbrev', 'contains', 'rule', 'wordorder', 'censored']);
  const STOPW = new Set(['if', 'the', 'patient', 'pt', 'by', 'to', 'or', 'and', 'status', 'info', 'information', 'of', 'is', 'was', 'a', 'an', 'per', 'on', 'for', 'value', 'answer', 'response']);
  const NOTSTATED_G = new RegExp(NOTSTATED.source, 'g');
  H.missingKind = (raw, opt = {}) => {
    const s = H.norm(raw);
    if (!s || BLANK.test(s) || BLANK_RAW.test(String(raw))) return 'blank';
    if (opt.num9 && SENTINEL.test(s.replace(/ /g, ''))) return 'misscode';
    if (NOTSTATED.test(s)) { const rest = s.replace(NOTSTATED_G, ' ').split(' ').filter((w) => w && !STOPW.has(w)); if (!rest.length) return 'notstated'; }
    return null;
  };
  const gkey = (name) => String(name).toLowerCase();
  // a recipe: {kind:'tal-harmonizer-recipe', groups:[{name, values:[spellings], missing?}], missingOut:'blank'|'name', lib:null|'auto'|library id}
  const OUTS = ['name', 'code', 'both', 'dummies'];
  const TYPES = ['words', 'multi', 'numbers', 'dates', 'keep'];
  const SEPOK = [';', ',', '/', '|', '+', 'and'];
  H.tidyRecipe = (r0) => {
    const r = r0 && typeof r0 === 'object' ? r0 : {};
    const list = Array.isArray(r.groups) ? r.groups : [];
    const type = TYPES.includes(r.type) ? r.type : null; const byStd = type === 'numbers' || type === 'dates';
    // a recipe that says nothing keeps missing kinds apart, unless it already has one Missing group (older recipes keep their single group and its code)
    const split = r.missSplit != null ? !!r.missSplit : !list.some((g) => g && g.missing);
    let missName = '';
    for (const g of list) if (g && g.missing && H.clean(g.name)) missName = H.clean(g.name);
    if (!missName) missName = 'Missing';
    let multiLabel = H.clean(r.multiLabel || ''), multiCode = r.multiCode == null ? '' : H.clean(String(r.multiCode));
    const order = [], byKey = new Map(), owner = new Map();
    for (const g of list) {
      if (!g || g.unsorted) continue;
      if (g.multi) { if (H.clean(g.name)) multiLabel = H.clean(g.name); if (g.code != null) multiCode = H.clean(String(g.code)); continue; }
      const name = H.clean(g.name); const std = g.std == null ? '' : String(g.std);
      const miss = !!g.missing || (!split && name && gkey(name) === gkey(missName));
      if (!miss && !name) continue;
      const mname = split ? name || 'Missing' : missName;
      const key = miss ? (split ? `${MISS}:${gkey(mname)}` : MISS) : byStd && std ? `std:${std}` : gkey(name);
      if (!byKey.has(key)) { const o = { name: miss ? mname : name, missing: miss, values: [] }; if (std && !miss) o.std = std; if (miss && split && MTYPE_IDS.includes(g.mtype)) o.mtype = g.mtype; byKey.set(key, o); order.push(key); }
      if (!miss && Array.isArray(g.also)) { const o = byKey.get(key); for (const a of g.also) { const c = H.clean(a); if (c && gkey(c) !== gkey(o.name) && c !== o.std && !(o.also || []).includes(c)) (o.also = o.also || []).push(c); } if (o.also) o.also = o.also.slice(0, 12); }
      const cd = g.code == null ? '' : H.clean(String(g.code)); if (cd && !byKey.get(key).code) byKey.get(key).code = cd;
      for (const v of Array.isArray(g.values) ? g.values : []) { const c = H.clean(v); if (c) owner.set(c, key); } // a later group wins, so a moved spelling leaves its old group
    }
    for (const [v, key] of owner) byKey.get(key).values.push(v);
    const src = typeof r.src === 'string' && r.src ? r.src : r.lib && r.lib !== 'auto' ? r.lib : list.some((g) => g && !g.missing && !g.unsorted && !g.multi) ? 'groups' : 'auto';
    const cuts = Array.isArray(r.cuts) ? [...new Set(r.cuts.map(Number).filter(Number.isFinite))].sort((a, b) => a - b) : [];
    return { kind: 'tal-harmonizer-recipe', version: 3, groups: order.map((k) => byKey.get(k)), missingOut: r.missingOut === 'name' ? 'name' : 'blank', output: OUTS.includes(r.output) ? r.output : 'name', ordered: !!r.ordered,
      src, type, seps: Array.isArray(r.seps) ? r.seps.filter((x) => SEPOK.includes(x)) : [], multiOut: r.multiOut === 'list' ? 'list' : 'label', multiLabel, multiCode,
      cuts, binPreset: typeof r.binPreset === 'string' ? r.binPreset : null, period: ['year', 'quarter', 'month', 'cuts'].includes(r.period) ? r.period : null, dcuts: Array.isArray(r.dcuts) ? r.dcuts.map(String) : [],
      ref: typeof r.ref === 'string' ? r.ref : null, approved: !!r.approved, lib: null, missSplit: split, cstyle: tidyStyle(r.cstyle),
      prev: r.prev && typeof r.prev === 'object' && r.prev.recipe && typeof r.prev.recipe === 'object' ? { note: H.clean(String(r.prev.note || '')).slice(0, 120), recipe: H.tidyRecipe({ ...r.prev.recipe, prev: null, history: [] }) } : null,
      // decisions the user makes about what is left over, and the recipe's identity, version history and approval
      pileRule: ['block', 'blank', 'separate'].includes(r.pileRule) ? r.pileRule : 'block', pileWhy: H.clean(String(r.pileWhy || '')).slice(0, 200),
      multiPartial: r.multiPartial === 'known' ? 'known' : 'cell',
      rid: typeof r.rid === 'string' ? r.rid.slice(0, 40) : '', rev: Number.isInteger(r.rev) && r.rev > 0 ? r.rev : 0,
      history: Array.isArray(r.history) ? r.history.filter((h) => h && typeof h === 'object').slice(-20).map((h) => ({ rev: Number.isInteger(h.rev) ? h.rev : 0, version: String(h.version || ''), at: String(h.at || ''), note: H.clean(String(h.note || '')).slice(0, 160), approved: !!h.approved, ...(h.recipe && typeof h.recipe === 'object' ? { recipe: H.tidyRecipe({ ...h.recipe, history: [], prev: null, approval: null }) } : {}) })) : [],
      approval: tidyApproval(r.approval), origin: tidyOrigin(r.origin) };
  };
  // where a recipe came from when it was migrated from settings saved before Dec 15 (provenance only; not part of the mapping)
  const tidyOrigin = (o) => (o && typeof o === 'object' && typeof o.from === 'string' ? { from: o.from.slice(0, 40), tool: String(o.tool || '').slice(0, 30), settings: String(o.settings || '').slice(0, 40), engine: String(o.engine || '').slice(0, 40) } : null);
  // an approval record: what was approved (mapping version and resolved mapping), on which data, when, and the validation result at that moment
  const tidyApproval = (a) => {
    if (!a || typeof a !== 'object' || typeof a.version !== 'string' || typeof a.data !== 'string' || typeof a.map !== 'string') return null;
    const v = a.validation && typeof a.validation === 'object' ? a.validation : {};
    return { version: a.version, data: a.data, map: a.map, column: String(a.column || ''), rows: Number.isFinite(+a.rows) ? +a.rows : 0, at: String(a.at || ''), engine: String(a.engine || ''),
      validation: { errors: Number.isFinite(+v.errors) ? +v.errors : 0, warnings: Number.isFinite(+v.warnings) ? +v.warnings : 0, list: Array.isArray(v.list) ? v.list.slice(0, 40).map((x) => String(x).slice(0, 300)) : [] } };
  };
  H.tidyApproval = tidyApproval;
  // code styles the user can apply: numbers (start, step), 1 and 0, letters (first, first N, A B C), or their own
  const tidyStyle = (c) => {
    if (!c || typeof c !== 'object') return null;
    const num = (x, d) => (Number.isFinite(+x) && String(x).trim() !== '' ? +x : d);
    return { style: ['num', '10', 'abc', 'own'].includes(c.style) ? c.style : 'num', start: num(c.start, 0), step: num(c.step, 1) || 1, one: typeof c.one === 'string' ? c.one : '',
      letters: ['first', 'firstn', 'seq'].includes(c.letters) ? c.letters : 'first', n: Math.max(1, Math.min(8, Math.round(num(c.n, 2)))) };
  };
  H.tidyStyle = tidyStyle;
  const seqLetter = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  // codes for categories (names, in order) under a style; clash lists codes that repeat
  H.styleCodes = (names, cs0) => {
    const cs = tidyStyle(cs0) || tidyStyle({});
    let codes;
    if (cs.style === '10') { const one = names.findIndex((n) => gkey(n) === gkey(cs.one)); codes = names.map((n, i) => (i === (one < 0 ? 0 : one) ? '1' : '0')); }
    else if (cs.style === 'abc') {
      const letters = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '');
      codes = names.map((n, i) => { if (cs.letters === 'seq') return seqLetter(i); const w = letters(n) || seqLetter(i); const k = cs.letters === 'first' ? 1 : cs.n; return w.slice(0, 1).toUpperCase() + (k > 1 ? w.slice(1, k).toLowerCase() : ''); });
    } else if (cs.style === 'own') codes = names.map(() => '');
    else codes = names.map((n, i) => String(Number((cs.start + i * cs.step).toFixed(6))));
    const seen = new Set(), clash = [];
    for (const c of codes) { if (c === '') continue; if (seen.has(c) && !clash.includes(c)) clash.push(c); seen.add(c); }
    return { codes, clash };
  };
  // missing kinds: kept apart by default for a new column, each with its own name and code.
  // An empty cell (no value, or empty text) is one kind: the file reader gives either one depending on the file format,
  // so telling them apart would record the file format, not the data.
  H.MISS_TYPES = [['blank', 'Empty cell'], ['space', 'Spaces only'], ['notrec', 'Not recorded'], ['notavail', 'Not available'], ['na', 'N/A (not applicable or not available)'],
    ['notappl', 'Not applicable'], ['notassess', 'Not assessed'], ['unknown', 'Unknown'], ['declined', 'Declined or refused']];
  const MTYPE_IDS = H.MISS_TYPES.map((x) => x[0]);
  const DECLINED = /\b(declin\w*|refus\w*|prefer(s|red)? not|chose not|choose not|not disclosed|did not (say|answer|disclose|specify)|didnt (say|answer)|no (answer|response)|unable to answer|wish(es)? not)\b/;
  const NOTAPPL = /\bnot applicable\b|^inapplicable$|^does not apply$/;
  const NOTAVAIL = /\bnot available\b|\bunavailable\b/;
  const NOTASSESS = /\bnot (assessed|done|tested|evaluated|measured|performed|examined|checked)\b|\bnever (assessed|tested|evaluated)\b|\bunable to (assess|determine|obtain)\b/;
  const NOTREC = /^(nan|null|nil|none recorded|missing|no data|n d|nd|x{2,}|0 0)$|\bnot (recorded|documented|reported|asked|obtained|collected|entered|captured|provided|given|stated|specified|answered)\b|\bnever asked\b|\bno data\b/;
  // which kind a missing entry is, and why (kept as the entry's provenance)
  H.missTypeWhy = (raw) => {
    if (raw == null || raw === '') return ['blank', 'the cell is empty'];
    const r = String(raw);
    if (!r.trim()) return ['space', 'the cell holds only spaces'];
    const t = r.trim();
    if (/^\?+$/.test(t)) return ['unknown', 'a question mark'];
    if (/^\((blank|empty)\)$/i.test(t)) return ['blank', `written as "${t}"`];
    if (/^[.\-\u2013\u2014_*#]+$/.test(t)) return ['notrec', `a placeholder ("${t}")`];
    if (/^#n\/a$/i.test(t)) return ['notrec', 'a spreadsheet lookup error (#N/A)'];
    if (/^\(null\)$/i.test(t)) return ['notrec', 'written as "(null)"'];
    const s = H.norm(t);
    if (!s) return ['notrec', `a placeholder ("${t}")`];
    if (/^(blank|empty)$/.test(s)) return ['blank', `written as "${t}"`];
    if (/^(na|n a)$/.test(s)) return ['na', '"N/A" can mean not applicable or not available'];
    if (DECLINED.test(s)) return ['declined', 'says declined or refused'];
    if (NOTAPPL.test(s)) return ['notappl', 'says not applicable'];
    if (NOTASSESS.test(s)) return ['notassess', 'says not assessed, not done or not tested'];
    if (NOTAVAIL.test(s)) return ['notavail', 'says not available'];
    if (NOTREC.test(s)) return ['notrec', 'says not recorded or missing'];
    if (SENTINEL.test(s.replace(/ /g, ''))) return ['notrec', 'a missing-value code (99, 999 and similar)'];
    return ['unknown', 'says unknown or not known'];
  };
  H.missType = (raw) => H.missTypeWhy(raw)[0];
  // libraries of standard names: suggestions only
  const LIBS = [['yesno', 'Yes / No', 'yesno'], ['sex', 'Sex', 'sex'], ['smoking', 'Smoking: never, former, current', 'smoking'], ['smoking-ever', 'Smoking: never, ever', 'smoking'],
    ['race-1997', 'Race: 1997 federal standard', 'race'], ['race-2024', 'Race: 2024 federal standard', 'race'], ['ethnicity', 'Ethnicity: Hispanic or not', 'ethnicity'], ['alcohol', 'Alcohol use', 'alcohol']];
  H.LIBS = LIBS.map(([id, name]) => [id, name]);
  const libSuggest = (lib, text, fuzzy) => {
    const [id, , base] = lib;
    const r = H.classify(text, base, { raceStd: id === 'race-2024' ? '2024' : '1997', multi: 'more', fuzzy: fuzzy || 'normal' });
    if (r.how === 'notstated') return MISS;
    if (r.to == null || r.how === 'unmatched' || r.how === 'check') return null;
    if (id === 'smoking-ever' && (r.to === 'Former' || r.to === 'Current')) return 'Ever';
    return r.to;
  };
  const groupSuggest = (lib, g, fuzzy) => {
    let s = libSuggest(lib, g.name, fuzzy); if (s) return s;
    const votes = new Map(); for (const [raw, n] of g.values.slice(0, 8)) { const x = libSuggest(lib, raw, fuzzy); if (x) votes.set(x, (votes.get(x) || 0) + n); }
    s = [...votes].sort((a, b) => b[1] - a[1])[0]; return s ? s[0] : null;
  };
  const guessLib = (groups, colName, fuzzy) => {
    const pool = groups.filter((g) => !g.missing && !g.code).slice(0, 300); const total = pool.reduce((a, g) => a + g.n, 0) || 1;
    let best = null;
    for (const lib of LIBS) {
      let hit = 0; for (const g of pool) { const s = groupSuggest(lib, g, fuzzy); if (s && s !== MISS) hit += g.n; }
      let score = hit / total; const K = KINDS[lib[2]]; if (K && K.col && K.col.test(String(colName || ''))) score += 0.05; // the column name only breaks ties
      else if (lib[2] === 'ethnicity') score -= 0.06; // Tool 9 H4: a yes/no column is not read as Hispanic ethnicity unless its name says so
      if (!best || score > best.score) best = { lib, score, share: hit / total };
    }
    return best && best.share >= 0.3 ? best : null;
  };
  // what a column looks like, for the column picker
  H.profileColumn = (cells, opt = {}) => {
    const counts = new Map(); let empty = 0, space = 0;
    for (const c of cells) { const k = c == null ? '' : H.clean(c); if (!k) { empty++; if (isSpace(c)) space++; continue; } counts.set(k, (counts.get(k) || 0) + 1); }
    const keys = [...counts.keys()]; const ex = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x[0]);
    const real = keys.filter((k) => !H.missingKind(k, opt)); const filled = cells.length - empty;
    const ints = real.length > 0 && real.every((k) => /^[-+]?\d{1,3}$/.test(k));
    let hint = 'text', groups = null;
    if (!real.length) hint = 'empty';
    else if (ints && real.length <= 12) hint = 'codes';
    else if (real.filter((k) => isNum(k.replace(/,/g, ''))).length > 0.8 * real.length) hint = 'numbers';
    else if (real.filter((k) => isDateish(k)).length > 0.8 * real.length) hint = 'dates';
    else if ((real.length > 200 && real.length > 0.5 * filled) || (real.length > 20 && real.length > 0.9 * filled)) hint = 'unique';
    if (hint === 'text' && real.length <= 5000) groups = new Set(real.map(H.fingerprint)).size;
    let multi = null; if (hint === 'text' && real.length <= 20000) { const m = new Map(); for (const k of real) m.set(k, counts.get(k)); multi = H.detectSeps(m); if (!multi.length) multi = null; }
    return { distinct: keys.length, empty, space, rows: cells.length, examples: ex, hint, groups, multi, missing: empty + keys.filter((k) => H.missingKind(k, opt)).reduce((a, k) => a + counts.get(k), 0) };
  };
  // group one column
  const groupWords = (cells, opt = {}) => {
    const fuzzy = opt.fuzzy || 'normal';
    const rec = opt.recipe ? H.tidyRecipe(opt.recipe) : null;
    const counts = new Map(); let empty = 0, space = 0;
    for (const c of cells) { const k = c == null ? '' : H.clean(c); if (!k) { if (isSpace(c)) space++; else empty++; continue; } counts.set(k, (counts.get(k) || 0) + 1); }
    const groups = new Map();
    const G = (key, name, missing) => { let g = groups.get(key); if (!g) { g = { key, name, missing: !!missing, n: 0, values: [], unsure: 0, fromRecipe: false, code: false, isNew: false }; groups.set(key, g); } return g; };
    const put = (raw, n, g, how) => { g.values.push([raw, n, how]); g.n += n; if (CHECK.has(how)) g.unsure++; };
    let left = [...counts];
    if (rec && rec.groups.length) {
      const exact = new Map(), normm = new Map(), fpm = new Map();
      rec.groups.forEach((g, ri) => { const gg = G(g.missing ? MISS : gkey(g.name), g.name, g.missing); gg.fromRecipe = true; gg.ri = ri; gg.ocode = g.code || ''; });
      for (const g of rec.groups) {
        const key = g.missing ? MISS : gkey(g.name);
        for (const v of g.values) { exact.set(v, key); const nv = H.norm(v); if (nv && !normm.has(nv)) normm.set(nv, key); const fv = H.fingerprint(v); if (fv && !fpm.has(fv)) fpm.set(fv, key); }
      }
      const rest = [];
      for (const [raw, n] of left) {
        const k = exact.get(raw); if (k) { put(raw, n, groups.get(k), 'recipe'); continue; }
        const nk = H.norm(raw); const k1 = nk ? normm.get(nk) : null;
        if (k1) { put(raw, n, groups.get(k1), 'spelling'); continue; }
        const k2 = nk ? fpm.get(H.fingerprint(raw)) : null;
        if (k2) { put(raw, n, groups.get(k2), 'wordorder'); continue; }
        rest.push([raw, n]);
      }
      left = rest;
    }
    const missName = rec ? (rec.groups.find((g) => g.missing) || {}).name || 'Missing' : 'Missing';
    const rest = new Map();
    for (const [raw, n] of left) { const m = H.missingKind(raw, opt); if (m) put(raw, n, G(MISS, missName, true), m); else rest.set(raw, n); }
    // new spellings that are close typos of a recipe spelling join that group
    if (rec && rec.groups.length && rest.size && fuzzy !== 'off') {
      const heads = []; for (const g of rec.groups) if (!g.missing) for (const v of g.values) { const sq = H.fingerprint(v).replace(/ /g, ''); if (sq.length >= 4 && !/\d/.test(sq)) heads.push([sq, gkey(g.name)]); }
      if (heads.length <= 3000 && rest.size <= 5000) for (const [raw, n] of [...rest]) {
        const sq = H.fingerprint(raw).replace(/ /g, ''); if (sq.length < 4 || /\d/.test(sq)) continue;
        let best = null, bd = 99;
        for (const [hs, key] of heads) { const a = allow(Math.min(sq.length, hs.length), fuzzy); if (!a || Math.abs(hs.length - sq.length) > a) continue; const d = tdist(sq, hs, a); if (d <= a && d < bd) { bd = d; best = key; } }
        if (best) { put(raw, n, groups.get(best), 'typo'); rest.delete(raw); }
      }
    }
    // number codes: never guessed, each code stays its own group until the user names it
    const missSet = new Set(groups.has(MISS) ? groups.get(MISS).values.map((v) => v[0]) : []);
    const realKeys = [...counts.keys()].filter((k) => !missSet.has(k));
    const isCodes = realKeys.length > 0 && realKeys.length <= 12 && realKeys.every((k) => /^[-+]?\d{1,3}$/.test(k));
    if (isCodes) for (const [raw, n] of rest) { const g = G(gkey(raw), raw, false); g.code = true; put(raw, n, g, 'code'); }
    else if (rest.size) {
      const cl = H.cluster(rest, { fuzzy });
      for (const [raw, n] of rest) { const c = cl.get(raw); const g = G(gkey(c.to), c.to, false); put(raw, n, g, c.how); }
    }
    if (empty) { const mg0 = G(MISS, missName, true); mg0.n += empty; mg0.empty = empty; }
    if (space) { const mg0 = G(MISS, missName, true); mg0.n += space; mg0.space = space; }
    let list = [...groups.values()];
    if (rec && rec.groups.length) for (const g of list) if (!g.fromRecipe) g.isNew = true;
    // short forms: "Y" for "Yes", "Cur" for "Current", "AA" for "African American", when only one group fits
    if (fuzzy !== 'off' && list.length <= 3000) {
      const full = list.filter((g) => !g.missing && !g.code).sort((a, b) => H.norm(a.name).length - H.norm(b.name).length);
      for (const g of full) {
        if (g.fromRecipe || !g.n) continue;
        const a = H.norm(g.name); if (!/^[a-z]{1,4}$/.test(a)) continue;
        if (SHORT_NOT.has(a)) continue; // shared fix H (Tool 9 H2): an answer word such as "no" is never a short form of another answer
        const fits = full.filter((h) => { if (h === g || !h.n) return false; const b = H.norm(h.name); if (b.length <= a.length) return false; const w = b.split(' '); return b.startsWith(a) && w[0].startsWith(a) ? true : (w.length >= 2 && w.length === a.length && w.map((x) => x[0]).join('') === a); });
        if (fits.length !== 1) continue;
        const h = fits[0];
        for (const [raw, n] of g.values) put(raw, n, h, 'abbrev');
        g.values = []; g.n = 0;
      }
      list = list.filter((g) => g.n || g.fromRecipe);
    }
    for (const g of list) g.values.sort((a, b) => b[1] - a[1]);
    list = list.filter((g) => g.n > 0);
    const ordered = !!(rec && rec.ordered);
    const RI = (g) => (g.ri == null ? 1e9 : g.ri);
    list.sort((a, b) => (a.missing - b.missing) || (ordered ? RI(a) - RI(b) : 0) || b.n - a.n || a.name.localeCompare(b.name));
    // suggestions from a library, only when asked
    let lib = null; const want = opt.lib || (rec && rec.lib) || null;
    if (want && list.length <= 5000) {
      const pick = want === 'auto' ? guessLib(list, opt.colName, fuzzy) : (() => { const l = LIBS.find((x) => x[0] === want); return l ? { lib: l, share: null } : null; })();
      lib = { req: want, id: pick ? pick.lib[0] : null, name: pick ? pick.lib[1] : '', share: pick ? pick.share : 0 };
      if (pick) for (const g of list) { if (g.missing || g.code) continue; const s = groupSuggest(pick.lib, g, fuzzy); if (s && (s === MISS || s !== g.name)) g.suggest = s === MISS ? '(missing)' : s; }
    } else if (want) lib = { req: want, id: null, name: '', share: 0, tooMany: true };
    let libHint = null;
    if (!want && list.length <= 300) { const g = guessLib(list, opt.colName, fuzzy); if (g && g.share >= 0.6 && list.some((x) => !x.missing && !x.code && groupSuggest(g.lib, x, fuzzy) && groupSuggest(g.lib, x, fuzzy) !== x.name)) libHint = { id: g.lib[0], name: g.lib[1] }; }
    const codes = isCodes ? realKeys.slice().sort((a, b) => +a - +b).map((k) => { const g = list.find((x) => x.values.some((v) => v[0] === k)); return [k, counts.get(k), g ? g.name : k]; }) : null;
    const missOut = rec ? rec.missingOut : 'blank'; const output = rec ? rec.output : 'name';
    const rows = []; for (const g of list) for (const [raw, n, how] of g.values) rows.push({ raw, n, how, group: g.name, missing: g.missing, to: g.missing ? (missOut === 'name' ? g.name : null) : g.name });
    const mg = list.find((g) => g.missing);
    return { rows, groups: list.map((g) => ({ name: g.name, ocode: g.ocode || '', n: g.n, missing: g.missing, empty: g.empty || 0, space: g.space || 0, code: g.code, unsure: g.unsure, isNew: g.isNew, suggest: g.suggest || null, values: g.values })),
      codes, empty, space, total: cells.length, distinct: counts.size, missingOut: missOut, output, ordered, missingName: mg ? mg.name : missName, lib, libHint, unsure: list.reduce((a, g) => a + g.unsure, 0) };
  };
  // the current groups of a column as an editable recipe (keeps recipe groups that have no rows in this table)
  // what a group writes for each output: the name, its code (numbers stay numbers) or both
  H.codeValue = (code) => { const c = code == null ? '' : String(code).trim(); return /^[-+]?\d+(\.\d+)?$/.test(c) ? Number(c) : c; };
  // pinAll: also keep entries placed by a suggestion (the user confirmed them). Without it, suggestions stay suggestions:
  // they are left out of the recipe and suggested again next time, so an unrelated edit never confirms them.
  H.recipeFrom = (col, o = {}) => {
    const prev = col.recipe ? H.tidyRecipe(col.recipe) : null;
    const keepV = (v) => o.pinAll || !CHECK.has(v[2]);
    const split = col.missSplit != null ? !!col.missSplit : !!(prev && prev.missSplit);
    const keyOf = (g) => (g.missing ? (split ? `${MISS}:${gkey(g.name)}` : MISS) : gkey(g.name));
    const groups = col.groups.map((g) => ({ name: g.name, missing: !!g.missing, unsorted: !!g.unsorted, multi: !!g.multi, code: g.ocode || '', ...(g.std ? { std: g.std } : {}), ...(g.also && g.also.length ? { also: g.also } : {}), ...(g.missing && g.mtype ? { mtype: g.mtype } : {}), values: g.std && (col.kind === 'numbers' || col.kind === 'dates') ? [] : g.values.filter(keepV).map((v) => v[0]) }));
    const have = new Set(col.groups.map(keyOf));
    if (prev && col.kind !== 'numbers' && col.kind !== 'dates') for (const g of prev.groups) if (!have.has(keyOf(g))) groups.push(g);
    return { ...(prev || {}), kind: 'tal-harmonizer-recipe', version: 3, groups, missingOut: col.missingOut || 'blank', output: col.output || 'name', ordered: !!col.ordered,
      src: col.srcUsed && col.srcUsed !== 'ranges' ? col.srcUsed : (prev ? prev.src : 'auto'), type: col.kindSet ? col.kind : prev ? prev.type : null,
      seps: col.kind === 'multi' && col.seps ? col.seps : prev ? prev.seps : [], multiOut: col.multiOut || 'label', multiLabel: col.multiLabel || '',
      cuts: col.kind === 'numbers' && col.cuts ? col.cuts : prev ? prev.cuts : [], binPreset: col.binPreset || (prev && prev.binPreset) || null, period: col.period || (prev && prev.period) || null, dcuts: col.dcuts || (prev && prev.dcuts) || [],
      ref: col.ref == null ? null : col.ref, approved: !!col.approved, lib: null, missSplit: split, cstyle: col.cstyle || (prev && prev.cstyle) || null, prev: col.prev || (prev && prev.prev) || null,
      pileRule: col.pileRule || (prev && prev.pileRule) || 'block', pileWhy: col.pileWhy != null ? col.pileWhy : prev ? prev.pileWhy : '', multiPartial: col.multiPartial || (prev && prev.multiPartial) || 'cell',
      rid: col.rid || (prev && prev.rid) || '', rev: col.rev || (prev && prev.rev) || 0, history: col.history || (prev && prev.history) || [], approval: col.approval !== undefined ? col.approval : prev ? prev.approval : null };
  };
  H.recipesToJson = (list) => JSON.stringify({ kind: 'tal-harmonizer-recipe', version: 3, note: 'A TAL harmonizer recipe: each column\'s group names and the spellings each group takes. Check that no spelling identifies a person before sharing this file.', columns: list.map(({ column, recipe }) => { const r = H.tidyRecipe(recipe); delete r.prev; return { column, ...r }; }) }, null, 1);
  // read a recipe file; also takes the earlier mapping files and template files
  H.recipesFromText = (text) => {
    const t = String(text || '').trim(); if (!t) return [];
    let j = null; if (t.startsWith('{') || t.startsWith('[')) j = JSON.parse(t);
    if (j && !Array.isArray(j) && Array.isArray(j.columns)) return j.columns.filter((c) => c && Array.isArray(c.groups)).map((c) => ({ column: c.column || '', recipe: H.tidyRecipe(c) }));
    if (j && !Array.isArray(j) && Array.isArray(j.groups)) return [{ column: j.column || '', recipe: H.tidyRecipe(j) }];
    const tpls = j && (j.kind === 'tal-harmonizer-template' || (Array.isArray(j.templates))) ? (Array.isArray(j.templates) ? j.templates : [j]) : null;
    if (tpls) return tpls.filter((x) => x && Array.isArray(x.cats)).map((x) => ({ column: x.column || '', recipe: H.tidyRecipe({ groups: x.cats.map((c) => ({ name: c.name, values: [c.name, ...(c.words || [])], missing: /^unknown/i.test(c.name) && false })) }) }));
    const rows = H.mapFromText(t); const by = new Map();
    for (const r of rows) { const k = r.col || '*'; if (!by.has(k)) by.set(k, new Map()); const m = by.get(k); const to = r.to === '' ? '\u0000' : r.to; if (!m.has(to)) m.set(to, []); m.get(to).push(r.from); }
    return [...by].map(([column, m]) => ({ column: column === '*' ? '' : column, recipe: H.tidyRecipe({ groups: [...m].map(([to, values]) => (to === '\u0000' ? { name: 'Missing', missing: true, values } : { name: to, values })) }) }));
  };

  /* ================= categories first (Dec 15, plan approved by the project owner) =================
     1 read the column's kind, 2 make the categories (suggested, a ready-made list or his own),
     3 pick codes, 4 review and approve. Words, several answers per cell, numbers and dates all
     end up as the same thing: a list of categories, each with the entries it takes. */
  const UNS = '\u0000unsorted';
  // ready-made lists without built-in rules: each category with the other ways it is written
  const SETS = [
    { id: 'severity', name: 'Severity: None, Mild, Moderate, Severe', ordered: true, cats: [['None', 'no', 'absent', 'nil', 'not present'], ['Mild', 'minimal', 'slight', 'low grade', 'min', 'trace'], ['Moderate', 'mod', 'medium', 'intermediate', 'moderately'], ['Severe', 'marked', 'high grade', 'significant', 'sev', 'extensive']] },
    { id: 'likert5', name: 'Agreement: Strongly disagree to Strongly agree', ordered: true, cats: [['Strongly disagree', 'sd', 'strong disagree'], ['Disagree', 'd', 'somewhat disagree'], ['Neutral', 'n', 'neither', 'neither agree nor disagree', 'undecided', 'not sure'], ['Agree', 'a', 'somewhat agree'], ['Strongly agree', 'sa', 'strong agree']] },
    { id: 'posneg', name: 'Result: Positive, Negative', ordered: false, cats: [['Positive', 'pos', '+', 'detected', 'reactive', 'present'], ['Negative', 'neg', '-', 'not detected', 'non reactive', 'nonreactive', 'absent', 'undetected']] },
    { id: 'normal', name: 'Normal, Abnormal', ordered: false, cats: [['Normal', 'wnl', 'within normal limits', 'unremarkable', 'nl', 'norm'], ['Abnormal', 'abn', 'abnl', 'not normal', 'remarkable']] },
    { id: 'side', name: 'Side: Left, Right, Both', ordered: false, cats: [['Left', 'l', 'lt', 'left sided', 'left side', 'sinistral'], ['Right', 'r', 'rt', 'right sided', 'right side', 'dextral'], ['Both', 'b', 'bilateral', 'bilat', 'both sides', 'bil']] },
  ];
  for (const s of SETS) { const m = new Map(); for (const [cat, ...syn] of s.cats) for (const w of [cat, ...syn]) { const n = H.norm(w) || String(w).trim(); if (n && !m.has(n)) m.set(n, cat); const f = H.fingerprint(w); if (f && !m.has(f)) m.set(f, cat); } s.index = m; }
  const LIST_NAMES = { yesno: 'Yes, No', sex: 'Sex: Female, Male, Other', smoking: 'Smoking: Never, Former, Current', 'smoking-ever': 'Smoking: Never, Ever', 'race-1997': 'Race (1997 federal standard)', 'race-2024': 'Race and ethnicity (2024 standard)', ethnicity: 'Ethnicity: Hispanic or not', alcohol: 'Alcohol: Never, Former, Current' };
  const LISTS = [
    ...LIBS.map((lib) => { const [id, , base] = lib; const K = KINDS[base]; const cats = (id === 'race-2024' ? K.cats2024 : id === 'smoking-ever' ? ['Never', 'Ever'] : K.cats).filter((c) => !/^unknown/i.test(c)); return { id, name: LIST_NAMES[id] || lib[1], cats, ordered: base === 'smoking' || base === 'alcohol', lib, col: K.col }; }),
    ...SETS.map((s) => ({ id: s.id, name: s.name, cats: s.cats.map((c) => c[0]), ordered: s.ordered, set: s, col: null })),
  ];
  H.LISTS = LISTS.map((L) => ({ id: L.id, name: L.name, cats: L.cats.slice(), ordered: L.ordered }));
  const listSuggest = (L, text) => {
    if (L.lib) return libSuggest(L.lib, text, 'normal');
    const n = H.norm(text) || String(text).trim(); return L.set.index.get(n) || L.set.index.get(H.fingerprint(text)) || null;
  };
  const listGroup = (L, g) => {
    let s = listSuggest(L, g.name); if (s) return s;
    const votes = new Map(); for (const [raw, n] of g.values.slice(0, 8)) { const x = listSuggest(L, raw); if (x) votes.set(x, (votes.get(x) || 0) + n); }
    s = [...votes].sort((a, b) => b[1] - a[1])[0]; return s ? s[0] : null;
  };
  // which ready-made list fits a column best; used only when it covers most rows
  const guessList = (groups, colName) => {
    const pool = groups.filter((g) => !g.missing && !g.code).slice(0, 300); const total = pool.reduce((a, g) => a + g.n, 0);
    if (!total) return null;
    let best = null;
    for (const L of LISTS) {
      let hit = 0; const used = new Set();
      for (const g of pool) { const s = listGroup(L, g); if (s && s !== MISS) { hit += g.n; used.add(s); } }
      if (used.size < Math.min(2, L.cats.length)) continue; // one category alone is not a fit
      let score = hit / total; if (L.col && L.col.test(String(colName || ''))) score += 0.05;
      if (!best || score > best.score) best = { L, score, share: hit / total };
    }
    return best && best.share >= 0.6 ? best : null;
  };
  // put one entry into one of the categories, or say it does not fit
  const sortOne = (text, cats, lists) => {
    const n = H.norm(text), fp = H.fingerprint(text); if (!n) return null;
    for (const c of cats) if (c.n === n || c.sn === n) return { to: c, how: 'same' };
    for (const c of cats) if (c.fp === fp || c.sfp === fp) return { to: c, how: 'wordorder' };
    for (const L of lists) {
      const s = listSuggest(L, text); if (s === MISS) return { to: MISS, how: 'rule' };
      if (s) { const ns = H.norm(s); const c = cats.find((x) => x.sn === ns || x.n === ns); if (c) return { to: c, how: 'rule' }; }
    }
    const tt = new Set(n.split(' ')); let best = null, bl = 0, tie = false;
    for (const c of cats) { const ct = c.n.split(' '); if (ct.every((w) => tt.has(w))) { if (ct.length > bl) { best = c; bl = ct.length; tie = false; } else if (ct.length === bl && c.i !== best.i) tie = true; } }
    if (best && !tie) return { to: best, how: 'contains' };
    if (best && tie) { const names = [...new Set(cats.filter((c) => c.n.split(' ').length === bl && c.n.split(' ').every((w) => tt.has(w))).map((c) => c.name))]; return { ambiguous: names, why: `contains the names of ${names.map((x) => `"${x}"`).join(' and ')}` }; }
    if (/^[a-z]{1,4}$/.test(n)) {
      const fits = cats.filter((c) => { const w = c.n.split(' '); return (w[0].startsWith(n) && c.n.length > n.length) || (w.length >= 2 && w.length === n.length && w.map((x) => x[0]).join('') === n); });
      const fi = new Set(fits.map((c) => c.i)); if (fi.size === 1) return { to: fits[0], how: 'abbrev' };
      if (fi.size > 1) return { ambiguous: [...new Set(fits.map((c) => c.name))], why: `a short form of ${fits.map((c) => `"${c.name}"`).join(' or ')}` };
    }
    const sq = fp.replace(/ /g, '');
    if (sq.length >= 4 && !/\d/.test(sq)) {
      let b = null, bd = 99, t2 = false;
      for (const c of cats) { const hs = c.fp.replace(/ /g, ''); const a = allow(Math.min(sq.length, hs.length), 'normal'); if (!a || Math.abs(hs.length - sq.length) > a) continue; const d = tdist(sq, hs, a); if (d <= a) { if (d < bd) { bd = d; b = c; t2 = false; } else if (d === bd && c.i !== b.i) t2 = true; } }
      if (b && !t2) return { to: b, how: 'typo' };
      if (b && t2) { const names = [...new Set(cats.filter((c) => { const hs = c.fp.replace(/ /g, ''); return tdist(sq, hs, 9) === bd; }).map((c) => c.name))]; return { ambiguous: names, why: `equally close to ${names.map((x) => `"${x}"`).join(' and ')}` }; }
    }
    return null;
  };
  const sortGroup = (g, cats, lists) => { let amb = null; let r = sortOne(g.name, cats, lists); if (r && !r.ambiguous) return r; if (r) amb = r; for (const [raw] of g.values.slice(0, 8)) { r = sortOne(raw, cats, lists); if (r && !r.ambiguous) return r; if (r && !amb) amb = r; } return amb; };
  H.CHECK_HOWS = CHECK;

  // several answers in one cell
  const SEPS = [[';', 'Semicolon ;'], [',', 'Comma ,'], ['/', 'Slash /'], ['|', 'Bar |'], ['+', 'Plus +'], ['and', 'The word "and"']];
  H.SEP_CHOICES = SEPS;
  const sepRe = (seps) => new RegExp(seps.map((s) => (s === 'and' ? '\\s+and\\s+' : s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))).join('|'), 'i');
  H.splitCell = (s, seps) => { const t = H.clean(s); if (!t) return []; if (!seps || !seps.length) return [t]; return t.split(sepRe(seps)).map(H.clean).filter(Boolean); };
  H.detectSeps = (counts) => {
    const whole = new Set(); let total = 0; for (const [k, n] of counts) { whole.add(H.norm(k)); total += n; }
    if (!total) return [];
    const out = [];
    for (const [sep] of SEPS) {
      let rowsWith = 0, known = 0, toks = 0;
      for (const [raw, n] of counts) { const parts = H.splitCell(raw, [sep]); if (parts.length < 2) continue; rowsWith += n; for (const p of parts) { toks++; if (whole.has(H.norm(p))) known++; } }
      if (!rowsWith) continue;
      const share = rowsWith / total, kn = known / toks, strong = sep === ';' || sep === '|';
      if ((strong && share >= 0.02 && kn >= 0.3) || (share >= 0.03 && kn >= 0.6)) out.push(sep);
    }
    return out;
  };

  // numbers into ranges
  const numOf = (s) => {
    let t = String(s == null ? '' : s).replace(/,/g, '').replace(/\s+/g, ''); let adj = 0;
    const m = /^(<=|>=|≤|≥|<|>)(.*)$/.exec(t); if (m) { t = m[2]; adj = m[1] === '<' ? -1e-9 : m[1] === '>' ? 1e-9 : 0; }
    return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? +t + adj : null;
  };
  H.numOf = numOf;
  /* Quantiles. Convention: Hyndman and Fan type 7 (the default in R, numpy and Excel PERCENTILE.INC).
     With N observations sorted x(0) <= ... <= x(N-1), the p quantile is x(k) + (h - k) * (x(k+1) - x(k)), h = (N - 1) p, k = floor(h).
     Every observation counts with its full frequency: pairs [value, count] are walked by cumulative count, never expanded or capped.
     Ties are ordinary repeated order statistics. A constant column gives that constant for every p. */
  const sortPairs = (pairs) => pairs.filter((x) => Number.isFinite(x[0]) && x[1] > 0).sort((a, b) => a[0] - b[0]);
  const orderStat = (sp, k) => { let c = 0; for (const [v, n] of sp) { c += n; if (k < c) return v; } return sp[sp.length - 1][0]; };
  H.wquantile = (pairs, p, sorted) => {
    const sp = sorted ? pairs : sortPairs(pairs); if (!sp.length) return null;
    const N = sp.reduce((a, x) => a + x[1], 0); const pp = Math.min(1, Math.max(0, +p));
    const h = (N - 1) * pp, k = Math.floor(h), f = h - k;
    const lo = orderStat(sp, k); if (f === 0 || k + 1 >= N) return lo;
    const hi = orderStat(sp, k + 1); return lo + f * (hi - lo);
  };
  // turn a list of numbers, or [value, count] pairs, into sorted pairs
  const asPairs = (x) => { if (x && x.pairs) return sortPairs(x.pairs); const m = new Map(); for (const v of x || []) if (Number.isFinite(v)) m.set(v, (m.get(v) || 0) + 1); return sortPairs([...m]); };
  H.asPairs = asPairs;
  const niceStep = (x) => { if (!(x > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(x))); const f = x / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; };
  H.BIN_PRESETS = [['median', 'Split at the middle'], ['thirds', 'Thirds'], ['quarters', 'Quarters'], ['steps', 'Equal steps'], ['age', 'Age: under 18, 18 to 39, 40 to 64, 65+'], ['age10', 'Age: 10-year bands'], ['bmi', 'BMI: WHO groups']];
  // cut points for a preset. Quantile cuts are the exact type 7 quantiles (rounded to 10 decimals to drop floating-point noise);
  // a cut equal to the lowest value, or the same as another cut, is dropped, and `collapsed` says how many were dropped.
  H.suggestCuts = (nums, how) => {
    const sp = asPairs(nums);
    if (how === 'age') return { cuts: [18, 40, 65] };
    if (how === 'bmi') return { cuts: [18.5, 25, 30], labels: ['Underweight', 'Normal weight', 'Overweight', 'Obese'] };
    if (!sp.length) return { cuts: [] };
    const min = sp[0][0], max = sp[sp.length - 1][0], span = max - min;
    const qs = (ps) => { const all = ps.map((p) => +H.wquantile(sp, p, true).toFixed(10)); const cuts = [...new Set(all)].filter((c) => c > min && c <= max).sort((a, b) => a - b); return { cuts, collapsed: ps.length - cuts.length, exact: all }; };
    if (how === 'median') return qs([0.5]);
    if (how === 'thirds') return qs([1 / 3, 2 / 3]);
    if (how === 'age10') { const c = []; for (let x = 10; x <= 100; x += 10) if (x > min && x <= max) c.push(x); return { cuts: c }; }
    // equal steps: about five ranges of the same width; the width is rounded to 1, 2 or 5 times a power of ten
    if (how === 'steps') { const st = niceStep(span / 5); const c = []; for (let x = Math.floor(min / st) * st + st; x <= max && c.length < 12; x = +(x + st).toFixed(10)) if (x > min) c.push(x); return { cuts: c, step: st }; }
    return qs([0.25, 0.5, 0.75]);
  };
  const fmtNum = (x) => String(+(+x).toFixed(6));
  const binLabels = (cuts, ints) => {
    const k = cuts.length; if (!k) return ['All values'];
    const L = [`Under ${fmtNum(cuts[0])}`];
    for (let i = 0; i < k - 1; i++) { const a = cuts[i], b = cuts[i + 1]; L.push(ints && Number.isInteger(a) && Number.isInteger(b) ? (b - 1 > a ? `${fmtNum(a)} to ${fmtNum(b - 1)}` : fmtNum(a)) : `${fmtNum(a)} to under ${fmtNum(b)}`); }
    L.push(`${fmtNum(cuts[k - 1])} and over`); return L;
  };
  const autoPreset = (colName, sp) => {
    const nm = String(colName || ''); const lo = sp[0][0], hi = sp[sp.length - 1][0];
    if (/\bbmi\b|body ?mass/i.test(nm) && lo > 5 && hi < 100) return 'bmi';
    if (/(^|[^a-z])age([^a-z]|$)/i.test(nm) && lo >= 0 && hi <= 120) return 'age';
    return 'quarters';
  };
  const pad2 = (x) => String(x).padStart(2, '0');
  const isoDay = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; };
  const realDay = (y, m, d) => { const t = Date.UTC(y, m - 1, d); const x = new Date(t); return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? t : null; }; // Tool 9 H5: 2024-02-30 is not a date
  const parseIso = (s) => { const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(s).trim()); if (m) return realDay(+m[1], +m[2], +m[3]); const u = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s).trim()); return u ? realDay(+u[3], +u[1], +u[2]) : null; };
  H.PERIODS = [['year', 'Year'], ['quarter', 'Year and quarter'], ['month', 'Year and month'], ['cuts', 'Before and after dates you choose']];

  const countCells = (cells) => { const counts = new Map(); let empty = 0, space = 0; for (const c of cells) { const k = c == null ? '' : H.clean(c); if (!k) { if (isSpace(c)) space++; else empty++; continue; } counts.set(k, (counts.get(k) || 0) + 1); } return { counts, empty, space }; };
  const missGroup = (rec, name) => { const rg = rec && rec.groups.find((g) => g.missing); return { name: rg ? rg.name : name || 'Missing', missing: true, n: 0, values: [], unsure: 0, empty: 0, space: 0, ocode: rg && rg.code ? rg.code : '' }; };
  // one Missing group split into types: the user's own missing groups first (by their spellings), then Unknown, Declined, Not recorded, Blank
  const splitMiss = (miss, rec) => {
    const rg = rec ? rec.groups.filter((g) => g.missing) : [];
    const subs = new Map(); const TL = new Map(H.MISS_TYPES);
    const mk = (key, name, code, mtype, ord) => { let g = subs.get(key); if (!g) { g = { name, missing: true, mtype: mtype || '', n: 0, values: [], unsure: 0, empty: 0, space: 0, ocode: code || '', ord }; subs.set(key, g); } return g; };
    rg.forEach((g, i) => mk(gkey(g.name), g.name, g.code, g.mtype || (H.MISS_TYPES.find((t) => gkey(t[1]) === gkey(g.name)) || [''])[0], i));
    const exact = new Map(), normm = new Map();
    for (const g of rg) for (const v of g.values) { exact.set(v, gkey(g.name)); const nv = H.norm(v); if (nv && !normm.has(nv)) normm.set(nv, gkey(g.name)); }
    const tgt = (t) => { const r = rg.find((g) => g.mtype === t) || rg.find((g) => gkey(g.name) === gkey(TL.get(t))); if (r) return subs.get(gkey(r.name)); return mk(gkey(TL.get(t)), TL.get(t), '', t, 100 + MTYPE_IDS.indexOf(t)); };
    for (const v of miss.values) { const k = exact.get(v[0]) || normm.get(H.norm(v[0])); const g = k ? subs.get(k) : tgt(H.missType(v[0])); g.values.push(v); g.n += v[1]; }
    if (miss.empty) { const g = tgt('blank'); g.n += miss.empty; g.empty += miss.empty; }
    if (miss.space) { const g = tgt('space'); g.n += miss.space; g.space += miss.space; }
    return [...subs.values()].filter((g) => g.n || g.values.length).sort((a, b) => a.ord - b.ord);
  };
  const pileGroup = (name) => ({ name, unsorted: true, n: 0, values: [], unsure: 0, missing: false, ocode: '' });

  // ranges or periods: one category per range, named and coded through the recipe
  const binColumn = (cells, rec, opt, kind) => {
    const { counts, empty, space } = countCells(cells);
    const miss = missGroup(rec), pile = pileGroup(kind === 'dates' ? 'Not a date' : 'Not a number');
    const val = new Map(); const pm = new Map();
    const parse = kind === 'dates' ? (opt.parseDate || parseIso) : numOf;
    const recMiss = new Set(); if (rec) for (const g of rec.groups) if (g.missing) for (const v of g.values) recMiss.add(H.clean(v));
    for (const [raw, n] of counts) {
      if (recMiss.has(raw)) { miss.values.push([raw, n, 'recipe']); miss.n += n; continue; }
      const m = H.missingKind(raw, opt); if (m) { miss.values.push([raw, n, m]); miss.n += n; continue; }
      const v = parse(raw); if (v == null || !Number.isFinite(v)) { pile.values.push([raw, n, 'unsorted']); pile.n += n; continue; }
      val.set(raw, v); pm.set(v, (pm.get(v) || 0) + n);
    }
    const sp = sortPairs([...pm]);
    let defs = [], idx, extra = {};
    if (kind === 'numbers') {
      let cuts = rec && rec.cuts && rec.cuts.length ? rec.cuts.slice() : null, preset = (rec && rec.binPreset) || null, labels = null, auto = false;
      let collapsed = 0;
      if (!cuts) { preset = preset || (sp.length ? autoPreset(opt.colName, sp) : 'quarters'); const sg = H.suggestCuts({ pairs: sp }, preset); cuts = sg.cuts; labels = sg.labels || null; auto = true; collapsed = sg.collapsed || 0; }
      else if (preset === 'bmi' && cuts.join() === '18.5,25,30') labels = H.suggestCuts([], 'bmi').labels;
      cuts = [...new Set(cuts.filter((x) => Number.isFinite(+x)).map(Number))].sort((a, b) => a - b);
      const ints = sp.every((x) => Number.isInteger(x[0]));
      const names = labels && labels.length === cuts.length + 1 ? labels : binLabels(cuts, ints);
      defs = names.map((nm, i) => ({ std: `bin${i}`, name: nm }));
      idx = (v) => { let i = 0; while (i < cuts.length && v >= cuts[i]) i++; return `bin${i}`; };
      extra = { cuts, binPreset: preset, binsAuto: auto, ints, collapsed, range: sp.length ? [sp[0][0], sp[sp.length - 1][0]] : null, nNum: sp.reduce((a, x) => a + x[1], 0) };
    } else {
      let period = (rec && rec.period) || 'year'; const readCut = opt.parseDate || parseIso; const badCuts = rec && rec.dcuts ? rec.dcuts.filter((x) => readCut(x) == null) : []; const dcuts = rec && rec.dcuts ? rec.dcuts.map(readCut).filter((x) => x != null).sort((a, b) => a - b) : [];
      if (period === 'cuts' && !dcuts.length) period = 'year';
      if (period === 'cuts') {
        const lab = [`Before ${isoDay(dcuts[0])}`]; for (let i = 0; i < dcuts.length - 1; i++) lab.push(`${isoDay(dcuts[i])} to ${isoDay(dcuts[i + 1] - 864e5)}`); lab.push(`${isoDay(dcuts[dcuts.length - 1])} and after`);
        defs = lab.map((nm, i) => ({ std: `cut${i}`, name: nm }));
        idx = (v) => { let i = 0; while (i < dcuts.length && v >= dcuts[i]) i++; return `cut${i}`; };
      } else {
        idx = (v) => { const d = new Date(v); const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1; return period === 'month' ? `${y}-${pad2(m)}` : period === 'quarter' ? `${y} Q${Math.ceil(m / 3)}` : String(y); };
        defs = [...new Set([...val.values()].map(idx))].sort().map((k) => ({ std: k, name: k }));
      }
      extra = { period, dcuts: dcuts.map(isoDay), ...(badCuts.length ? { badCuts } : {}) };
    }
    const byStd = new Map();
    const groups = defs.map((d) => { const rg = rec && rec.groups.find((g) => g.std === d.std); const g = { name: rg ? rg.name : d.name, std: d.std, ocode: rg && rg.code ? rg.code : '', n: 0, values: [], unsure: 0, missing: false, lo: null, hi: null }; byStd.set(d.std, g); return g; });
    for (const [raw, v] of val) {
      const g = byStd.get(idx(v)); if (!g) continue; const n = counts.get(raw);
      const cens = kind === 'numbers' && /^\s*(<=|>=|≤|≥|<|>)/.test(raw);
      g.values.push(cens ? [raw, n, 'censored', `a limit, not a measured value; read as just ${/^\s*(<|≤)/.test(raw) ? 'below' : 'above'} ${String(raw).replace(/^\s*(<=|>=|≤|≥|<|>)\s*/, '')}`] : [raw, n, 'range']); g.n += n; if (cens) g.unsure += n > 0 ? 1 : 0;
      if (g.lo == null || v < g.lo) g.lo = v; if (g.hi == null || v > g.hi) g.hi = v;
    }
    for (const g of groups) g.values.sort((a, b) => b[1] - a[1]);
    if (empty) { miss.n += empty; miss.empty = empty; }
    if (space) { miss.n += space; miss.space = space; }
    return { groups, miss, pile, counts, empty: empty + space, extra };
  };

  // the column as categories: words (and the answers inside cells) are sorted into categories
  const categorize = (base, rec, opt) => {
    const want = rec ? rec.src : 'auto';
    let list = null, src = want, auto = false;
    const recCats = rec ? rec.groups.filter((g) => !g.missing) : [];
    if (want === 'auto') { if (!recCats.length) { const gl = guessList(base.groups, opt.colName); if (gl) { list = gl.L; auto = true; } } src = list ? list.id : 'groups'; }
    else if (want !== 'groups' && want !== 'mine') { list = LISTS.find((L) => L.id === want) || null; if (!list) src = 'groups'; }
    const miss0 = base.groups.find((g) => g.missing);
    const miss = miss0 ? { ...miss0, values: miss0.values.slice() } : missGroup(rec, base.missingName);
    if (src === 'groups') {
      const groups = base.groups.filter((g) => !g.missing).map((g) => ({ ...g }));
      return { groups, miss, pile: null, src, srcAuto: false, list: null, ordered: rec ? rec.ordered : false };
    }
    const defs = recCats.length ? recCats.map((g) => ({ name: g.name, std: g.std || '', code: g.code || '', also: g.also || [] })) : list ? list.cats.map((n) => ({ name: n, std: n, code: '', also: [] })) : [];
    const cats = defs.map((c, i) => ({ ...c, i, key: gkey(c.name), n: H.norm(c.name), sn: H.norm(c.std || c.name), fp: H.fingerprint(c.name), sfp: H.fingerprint(c.std || c.name) }));
    // a merged category also answers to the names of the categories merged into it (as suggestions only)
    for (const c of cats.slice()) for (const a of c.also || []) cats.push({ ...c, key: '\u0001alias', n: H.norm(a), sn: H.norm(a), fp: H.fingerprint(a), sfp: H.fingerprint(a), alias: true });
    const lists = list ? [list] : LISTS.filter((L) => { const hits = L.cats.filter((x) => cats.some((c) => c.n === H.norm(x) || c.sn === H.norm(x))).length; return hits > 0 && hits >= Math.min(2, cats.length); });
    const out = defs.map((c) => ({ name: c.name, std: c.std, also: c.also, ocode: c.code, n: 0, missing: false, values: [], unsure: 0, code: false, isNew: false }));
    const pile = pileGroup('Not sorted yet');
    for (const g of base.groups) {
      if (g.missing) continue;
      let tgt = !g.isNew ? cats.find((c) => c.key === gkey(g.name)) : null, how = null, amb = null;
      if (!tgt && !g.code && cats.length) { const r = sortGroup(g, cats, lists); if (r) { if (r.to === MISS) { for (const v of g.values) { miss.values.push([v[0], v[1], 'notstated']); miss.n += v[1]; } continue; } if (r.ambiguous) amb = r; else { tgt = r.to; how = r.to.alias && (r.how === 'same' || r.how === 'wordorder') ? 'rule' : r.how; } } }
      const into = tgt ? out[tgt.i] : pile;
      const raceList = list && list.lib && (list.lib[2] === 'race' || list.lib[2] === 'ethnicity');
      for (const [raw, n, h] of g.values) {
        let hh = tgt ? (h === 'recipe' ? h : how && how !== 'same' && how !== 'spelling' ? how : h) : 'unsorted', note = '';
        if (!tgt && amb) { hh = 'ambiguous'; note = amb.why; }
        else if (!tgt && (raceList || lists.some((L) => L.lib && (L.lib[2] === 'race' || L.lib[2] === 'ethnicity'))) && H.originWord(raw)) { hh = 'origin'; note = ORIGIN_WHY; }
        into.values.push(note ? [raw, n, hh, note] : [raw, n, hh]); into.n += n; if (CHECK.has(hh)) into.unsure++;
      }
    }
    for (const g of out) g.values.sort((a, b) => b[1] - a[1]);
    pile.values.sort((a, b) => b[1] - a[1]);
    return { groups: out, miss, pile, src, srcAuto: auto, list, ordered: rec ? rec.ordered || (!recCats.length && !!(list && list.ordered)) : !!(list && list.ordered) };
  };

  H.groupColumn = (cells, opt = {}) => {
    const rec = opt.recipe ? H.tidyRecipe(opt.recipe) : null;
    const prof = H.profileColumn(cells, opt);
    // the profiler recommends a reading; it never decides for whole numbers with few values (codes or counts?)
    const autoKind = prof.hint === 'numbers' ? 'numbers' : prof.hint === 'dates' ? 'dates' : prof.hint === 'codes' ? 'keep' : prof.multi && prof.multi.length ? 'multi' : 'words';
    const kind = (rec && rec.type) || autoKind;
    const ADV = { codes: `Whole numbers with ${prof.distinct} different values. They could be codes for categories (read as words) or counts and scores (read as numbers). TAL leaves the column unchanged until you choose.`,
      numbers: 'Most entries are numbers, so TAL suggests reading it as numbers and putting them into ranges.', dates: 'Most entries are dates, so TAL suggests grouping them into periods.',
      multi: `Some cells hold several answers split by ${(prof.multi || []).map((x) => (x === 'and' ? '"and"' : `"${x}"`)).join(' or ')}.`, unique: 'Almost every row is different (IDs or free text); grouping may not help.', text: 'Text with repeated values: TAL suggests grouping them into categories.', empty: 'Empty or only missing entries.' };
    const typeAdvice = { hint: prof.hint, kind: autoKind, why: ADV[prof.hint === 'text' && autoKind === 'multi' ? 'multi' : prof.hint] || '' };
    const common = { kind, autoKind, typeAdvice, kindSet: !!(rec && rec.type), total: cells.length, pileRule: rec ? rec.pileRule : 'block', pileWhy: rec ? rec.pileWhy : '', multiPartial: rec ? rec.multiPartial : 'cell', approval: rec ? rec.approval : null, history: rec ? rec.history : [], rid: rec ? rec.rid : '', rev: rec ? rec.rev : 0, missSplit: rec ? rec.missSplit : true, cstyle: rec ? rec.cstyle : null, prev: rec && rec.prev ? rec.prev : null, missingOut: rec ? rec.missingOut : 'blank', output: rec ? rec.output : 'name', ref: rec ? rec.ref : null, approved: !!(rec && rec.approved), multiOut: rec ? rec.multiOut : 'label', src: rec ? rec.src : 'auto', lists: H.LISTS.map((L) => [L.id, L.name]) };
    if (kind === 'keep') { const { counts, empty } = countCells(cells); return { ...common, rows: [], groups: [], codes: null, empty, distinct: counts.size, ordered: false, missingName: 'Missing', unsure: 0, unsorted: 0 }; }
    let groups, miss, pile, more = {};
    if (kind === 'numbers' || kind === 'dates') {
      const r = binColumn(cells, rec, opt, kind); groups = r.groups; miss = r.miss; pile = r.pile; more = { ...r.extra, distinct: r.counts.size, empty: r.empty, ordered: true, srcUsed: 'ranges', codes: null };
    } else {
      let list = cells, seps = null;
      if (kind === 'multi') {
        seps = rec && rec.seps && rec.seps.length ? rec.seps : (prof.multi && prof.multi.length ? prof.multi : [';']);
        list = []; for (const c of cells) { const p = H.splitCell(c, seps); if (!p.length) list.push(isSpace(c) ? String(c) : ''); else list.push(...p); }
      }
      const base = groupWords(list, { ...opt, recipe: rec && rec.groups.length ? { ...rec, ordered: false, lib: null } : null, lib: null });
      const cat = categorize(base, rec, opt);
      groups = cat.groups; miss = cat.miss; pile = cat.pile;
      more = { srcUsed: cat.src, srcAuto: cat.srcAuto, listName: cat.list ? cat.list.name : '', ordered: cat.ordered, distinct: base.distinct, empty: kind === 'multi' ? cells.filter((c) => !H.clean(c == null ? '' : c)).length : base.empty, seps, answers: kind === 'multi' ? list.length : null, codesBase: base.codes };
      if (cat.src === 'groups' && more.ordered) { const R = rec ? rec.groups.filter((g) => !g.missing).map((g) => gkey(g.name)) : []; const ri = (g) => { const i = R.indexOf(gkey(g.name)); return i < 0 ? 1e9 : i; }; groups.sort((a, b) => ri(a) - ri(b) || b.n - a.n); }
    }
    let list = [...(pile && pile.n ? [pile] : []), ...groups];
    // a row with several answers: either a category named like "More than one", or a category of its own
    let multiTarget = null, multiN = 0;
    if (kind === 'multi') {
      const look = new Map(); list.forEach((g, gi) => { for (const v of g.values) look.set(v[0], g); });
      for (const c of cells) { const s = new Set(); for (const p of H.splitCell(c, more.seps)) { const g = look.get(H.clean(p)); if (g && !g.unsorted) s.add(g); } if (s.size > 1) multiN++; }
      multiTarget = groups.find((g) => /^(more than one|multiple|two or more|mixed|multiracial)/i.test(g.name)) || null;
      if (!multiTarget && common.multiOut === 'label') { const mg = { name: (rec && rec.multiLabel) || 'More than one', multi: true, n: multiN, values: [], unsure: 0, missing: false, ocode: (rec && rec.multiCode) || '' }; list.push(mg); }
    }
    const missList = miss && (miss.n || miss.values.length) ? (common.missSplit ? splitMiss(miss, rec) : [miss]) : [];
    list.push(...missList);
    if (kind === 'multi') { // count rows, not answers
      const look = new Map(); for (const g of list) for (const v of g.values) look.set(v[0], g);
      const pseudo = list.find((g) => g.multi) || multiTarget; const rn = new Map(); const mrows = new Map();
      const blankG = missList.find((g) => g.empty) || missList[0] || null; const spaceG = missList.find((g) => g.space) || blankG;
      const add = (g) => rn.set(g, (rn.get(g) || 0) + 1);
      let partialCells = 0, partialMissing = 0;
      for (const c of cells) {
        const parts = H.splitCell(c, more.seps); const s = new Set(); let unk = 0, mp = 0; for (const p of parts) { const g = look.get(H.clean(p)); if (g && !g.unsorted && !g.missing) s.add(g); else if (g && g.missing) mp++; else unk++; }
        if (s.size && unk) partialCells++; if (s.size && mp) partialMissing++;
        if (!s.size) {
          let mg0 = null;
          if (!parts.length) mg0 = isSpace(c) ? spaceG : blankG; else { const gs = parts.map((p) => look.get(H.clean(p))); if (gs.every((g) => g && g.missing)) mg0 = gs[0]; }
          if (mg0) mrows.set(mg0, (mrows.get(mg0) || 0) + 1);
          continue;
        }
        if (s.size === 1) add([...s][0]); else if (common.multiOut === 'list') s.forEach(add); else if (pseudo) add(pseudo);
      }
      for (const g of list) if (!g.unsorted) g.n = g.missing ? mrows.get(g) || 0 : rn.get(g) || 0;
      more.partialCells = partialCells; more.partialMissing = partialMissing;
    }
    const rows = [];
    list.forEach((g, gi) => { for (const [raw, n, how] of g.values) rows.push({ raw, n, how, gi, group: g.name, missing: !!g.missing, unsorted: !!g.unsorted, to: g.unsorted ? raw : g.missing ? (common.missingOut === 'name' ? g.name : null) : g.name }); });
    const codesBase = more.codesBase; delete more.codesBase;
    const codes = codesBase ? codesBase.map(([k, n]) => { const g = list.find((x) => x.values.some((v) => v[0] === k)); return [k, n, g && !g.unsorted ? g.name : k]; }) : null;
    const mg = list.find((g) => g.missing);
    return { ...common, ...more, rows, codes, multiN, multiTarget: multiTarget ? multiTarget.name : null, multiLabel: (rec && rec.multiLabel) || 'More than one',
      groups: list.map((g) => ({ name: g.name, std: g.std || '', ...(g.also && g.also.length ? { also: g.also } : {}), ocode: g.ocode || '', n: g.n, missing: !!g.missing, mtype: g.mtype || '', unsorted: !!g.unsorted, multi: !!g.multi, empty: g.empty || 0, space: g.space || 0, code: !!g.code, unsure: g.unsure || 0, isNew: !!g.isNew, lo: g.lo == null ? null : g.lo, hi: g.hi == null ? null : g.hi, values: g.values })),
      missingName: mg ? mg.name : 'Missing', unsure: list.reduce((a, g) => a + (g.unsure || 0), 0), unsorted: pile ? pile.n : 0, unsortedEntries: pile ? pile.values.length : 0 };
  };

  // code ideas that fit the categories
  H.schemes = (cats, o = {}) => {
    const names = cats.map((c) => (typeof c === 'string' ? c : c.name)); const k = names.length; const out = [];
    if (!k) return out;
    const seq = (s) => names.map((_, i) => String(i + s));
    if (k === 2) out.push({ id: '10a', label: `1 = ${names[0]}, 0 = ${names[1]}`, codes: ['1', '0'] }, { id: '10b', label: `0 = ${names[0]}, 1 = ${names[1]}`, codes: ['0', '1'] }, { id: '1n', label: `1 = ${names[0]}, 2 = ${names[1]}`, codes: ['1', '2'] });
    else { out.push({ id: '0n', label: `0 to ${k - 1}${o.ordered ? ', in order' : ', in this order'}`, codes: seq(0) }, { id: '1n', label: `1 to ${k}${o.ordered ? ', in order' : ', in this order'}`, codes: seq(1) }); }
    if (k > 2 && !o.ordered && o.counts) { const rank = names.map((_, i) => i).sort((a, b) => o.counts[b] - o.counts[a]); const codes = []; rank.forEach((i, r) => { codes[i] = String(r + 1); }); out.push({ id: 'size', label: '1 to ' + k + ', most rows first', codes }); }
    const words = names.map((n) => H.norm(n).replace(/[^a-z0-9 ]/g, '').split(' ').filter(Boolean));
    for (const len of [1, 2, 3]) {
      const codes = words.map((w) => (w.length > 1 && len === 1 ? w.map((x) => x[0]).join('') : (w[0] || '').slice(0, len)).toUpperCase());
      if (codes.every(Boolean) && new Set(codes).size === k) { out.push({ id: 'abc', label: `Letters: ${codes.slice(0, 4).join(', ')}${k > 4 ? '…' : ''}`, codes }); break; }
    }
    return out;
  };
  H.MISS_CODES = [['', 'Blank'], ['9', '9'], ['99', '99'], ['-1', '-1'], ['NA', 'NA']];

  if (typeof module !== 'undefined' && module.exports) module.exports = H;
  root.RTHarm = H;
})(typeof window !== 'undefined' ? window : globalThis);
