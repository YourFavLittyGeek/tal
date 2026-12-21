/* Made-up sample workspace for every tool. Every MRN, name, date, code and value here is invented. */
(function (root) {
  const RT = root.RT || require('../core.js');
  const mk = root.makeSample ? { makeSample: root.makeSample, materialize: root.materialize } : require('./sample.js');
  RT.sampleWorkspace = () => {
    const S = mk.makeSample();
    let a = 7719;
    const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const DAY = 86400000, iso = (ms) => RT.iso(ms);
    const tables = {};
    const fromS = (aoa) => RT.fromAoa(aoa);
    tables['Lab export'] = fromS(S.Labs);
    tables['MRI dates'] = fromS(S.Radiology);
    const N = 36, mrns = Array.from({ length: N }, (_, i) => String(99000100 + i * 7));
    // index date = first MRI date (or a made-up one)
    const firstMri = new Map();
    for (const r of tables['MRI dates'].rows) { const d = RT.date(r[1]); if (d == null) continue; const m = RT.mrn(r[0]); if (!firstMri.has(m) || d < firstMri.get(m)) firstMri.set(m, RT.dayOf(d)); }
    const idx = mrns.map((m) => firstMri.get(m) || Date.UTC(2024, 0, 1) + ri(0, 500) * DAY);
    // cohort
    const smokes = ['never', 'Never smoker', 'former', 'quit 2010', 'current', 'Current every day smoker', '1 ppd', 'ex-smoker', 'denies', '', 'Unknown'];
    const races = ['White', 'white', 'Caucasian', 'Black or African American', 'AA', 'Asian', 'Other', 'Declined', 'Unknown', 'White'];
    const C = { cols: ['MRN', 'Age', 'Sex', 'Index Date', 'Hypertension', 'Diabetes', 'Heart failure', 'Prior stroke', 'Vascular disease', 'Smoking status', 'Race', 'Education years', 'Anticoagulant', 'NIHSS admission', 'ICH at follow-up', 'mRS 90 days', 'Death Date', 'Last Follow-up'], rows: [] };
    mrns.forEach((m, i) => {
      const age = ri(42, 89), htn = rnd() < 0.6 ? 1 : 0, dm = rnd() < 0.3 ? 'Yes' : 'No', ac = rnd() < (age > 70 ? 0.6 : 0.35) ? 1 : 0;
      const nih = ri(0, 24); const ich = rnd() < 0.08 + 0.12 * ac + (age > 75 ? 0.08 : 0) ? 1 : 0;
      const dead = rnd() < 0.15; const fu = idx[i] + ri(60, 900) * DAY;
      C.rows.push([m, i === 9 ? 212 : age, pick(['F', 'M', 'Female', 'Male']), iso(idx[i]), htn, dm, rnd() < 0.15 ? 'Y' : 'N', rnd() < 0.25 ? 1 : 0, rnd() < 0.2 ? 1 : 0, pick(smokes), pick(races), ri(8, 20),
        ac, nih, ich, Math.min(6, Math.max(0, Math.round(nih / 5 + rnd() * 2))), dead ? iso(idx[i] + ri(20, 700) * DAY) : '', i === 14 ? iso(idx[i] - 30 * DAY) : iso(fu)]);
    });
    tables['Cohort'] = C;
    // diagnoses
    const DX = ['I10', 'E11.9', 'E11.65', 'I48.91', 'I50.9', 'I63.9', 'G45.9', 'I25.10', 'I73.9', 'N18.3', 'K70.30', 'K74.60', 'C50.911', 'C78.00', 'F03.90', 'J44.9', 'M05.79', 'K25.9', 'E66.9', 'F32.9', 'I61.9', 'D68.9', 'G81.90', 'B20'];
    const D = { cols: ['MRN', 'ICD-10 Code', 'Diagnosis Date'], rows: [] };
    mrns.forEach((m, i) => { const k = ri(1, 7); for (let j = 0; j < k; j++) D.rows.push([m, pick(DX), iso(idx[i] + ri(-1500, 200) * DAY)]); });
    D.rows.push([mrns[3], 'I61.9', iso(idx[3] + 120 * DAY)], [mrns[5], 'I61.0', iso(idx[5] + 40 * DAY)]);
    tables['Diagnoses'] = D;
    // medications (free text)
    const MEDS = ['Eliquis 5 mg BID', 'apixaban 2.5mg twice daily', 'XARELTO 20 MG TAB', 'rivaroxaban 15 mg daily', 'warfarin 5 mg', 'Coumadin 2.5 mg tab', 'Pradaxa 150 mg', 'aspirin 81 mg', 'ASA 325', 'clopidogrel 75 mg daily', 'Plavix', 'atorvastatin 40 mg qhs', 'Lipitor 80', 'metoprolol succinate 50 mg', 'lisinopril 10 mg', 'levetiracetam 500 mg BID', 'Keppra 750', 'metformin 1000 mg BID'];
    const M = { cols: ['MRN', 'Medication', 'Start Date', 'Stop Date'], rows: [] };
    mrns.forEach((m, i) => { const k = ri(1, 4); for (let j = 0; j < k; j++) { const s = idx[i] + ri(-400, 60) * DAY; M.rows.push([m, pick(MEDS), iso(s), rnd() < 0.6 ? iso(s + ri(30, 500) * DAY) : '']); } });
    tables['Medications'] = M;
    // refills
    const F = { cols: ['MRN', 'Drug', 'Fill Date', 'Days Supply'], rows: [] };
    mrns.slice(0, 20).forEach((m, i) => { let d = idx[i]; const drug = pick(['apixaban', 'Eliquis', 'rivaroxaban', 'warfarin']); while (d < idx[i] + 365 * DAY) { F.rows.push([m, drug, iso(d), pick([30, 30, 90])]); d += (F.rows[F.rows.length - 1][3] + ri(-5, 25)) * DAY; } });
    tables['Pharmacy fills'] = F;
    // reports
    const REP = [
      'IMPRESSION: Multiple (approximately 6) lobar cerebral microbleeds in the occipital lobes. Focal cortical superficial siderosis over the right convexity. Fazekas grade 2 white matter hyperintensities.',
      'No acute infarct. No intracranial hemorrhage. No microbleeds. Mild periventricular white matter hyperintensities, Fazekas 1.',
      'Two punctate microbleeds in the left thalamus. Chronic lacunar infarct in the right basal ganglia. Fazekas grade 3.',
      'Possible single microbleed in the left frontal lobe, versus flow void. No superficial siderosis.',
      'Acute infarct in the left MCA territory with restricted diffusion. No hemorrhagic transformation.',
      'Left lobar intracerebral hemorrhage, 3.2 cm, with surrounding edema. Numerous microbleeds. Convexity SAH in the right central sulcus.',
      'Unremarkable MRI of the brain. No evidence of aneurysm.',
      'A 4 mm aneurysm of the right MCA bifurcation. No hemorrhage. Fazekas grade 1.',
      'Microbleeds are not seen. Superficial siderosis cannot be excluded on this motion-degraded study.',
      'Moderate generalized volume loss. Scattered white matter disease. Three microbleeds in the cerebellum.',
    ];
    const R = { cols: ['MRN', 'Report Date', 'Report Text'], rows: [] };
    mrns.slice(0, 30).forEach((m, i) => R.rows.push([m, iso(idx[i]), REP[i % REP.length]]));
    tables['MRI reports'] = R;
    // PHQ-9 items
    const Q = { cols: ['MRN', ...Array.from({ length: 9 }, (_, k) => `PHQ Q${k + 1}`), 'Education years'], rows: [] };
    mrns.slice(0, 24).forEach((m, i) => Q.rows.push([m, ...Array.from({ length: 9 }, (_, k) => (i === 3 && k === 4 ? '' : i === 7 && k === 2 ? 5 : k === 8 ? (rnd() < 0.1 ? 1 : 0) : ri(0, 3))), ri(8, 20)]));
    tables['PHQ-9 survey'] = Q;
    // a registry with near-duplicate patients (made-up names)
    const FN = ['Alex', 'Jordan', 'Sam', 'Taylor', 'Riley', 'Casey', 'Morgan', 'Jamie', 'Avery', 'Quinn', 'Rowan', 'Skyler'];
    const LN = ['Nguyen', 'Garcia', 'Olsen', 'Patel', 'Kowalski', 'Haddad', 'Lindqvist', 'Moreau', 'Okafor', 'Brennan', 'Silva', 'Tanaka'];
    const G = { cols: ['MRN', 'First Name', 'Last Name', 'Birth Date', 'Sex', 'ZIP'], rows: [] };
    for (let i = 0; i < 24; i++) G.rows.push([String(99100000 + i * 13), FN[i % 12], LN[(i * 5) % 12], iso(Date.UTC(1940 + ri(0, 45), ri(0, 11), ri(1, 28))), pick(['F', 'M']), String(55900 + ri(0, 99))]);
    const dup = (k, f) => { const r = G.rows[k].slice(); f(r); G.rows.push(r); };
    dup(2, (r) => { r[0] = '99109991'; r[2] = r[2].replace(/s/, 'z'); });
    dup(5, (r) => { r[0] = '99109992'; const [y, mo, d] = r[3].split('-'); if (+d <= 12) r[3] = `${y}-${d}-${mo}`; else r[3] = `${y}-${mo}-${String(+d - 1).padStart(2, '0')}`; });
    dup(9, (r) => { r[0] = '99109993'; r[1] = r[1].slice(0, 3); });
    tables['Patient registry'] = G;
    // two versions of a cohort file
    const v1 = { cols: ['MRN', 'Age', 'Sex', 'Outcome'], rows: mrns.slice(0, 12).map((m, i) => [m, C.rows[i][1], C.rows[i][2], C.rows[i][14]]) };
    const v2 = RT.copy(v1); v2.rows[2][1] = v2.rows[2][1] + 1; v2.rows[5][3] = v2.rows[5][3] ? 0 : 1; v2.rows.splice(8, 1); v2.rows.push([mrns[20], 61, 'F', 0]); v2.cols.push('Site'); v2.rows.forEach((r) => r.push('A'));
    tables['Cohort v1'] = v1; tables['Cohort v2'] = v2;
    // made-up encounters for the Last encounter finder (Dec 19 2026): long date-times in several styles, blanks, year 9999
    // placeholders, future visits (2030 and later) and a few unreadable dates. Own random numbers, so the tables above do not change.
    { let b = 4421; const r2 = () => { b |= 0; b = (b + 0x6d2b79f5) | 0; let x = Math.imul(b ^ (b >>> 15), 1 | b); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
      const i2 = (lo, hi) => lo + Math.floor(r2() * (hi - lo + 1)), p2 = (arr) => arr[Math.floor(r2() * arr.length)];
      const kinds = ['Office visit', 'Telephone', 'ED visit', 'MRI', 'Lab draw', 'Video visit'];
      const styles = [
        (d, h, mi) => `${d.m}/${d.d}/${d.y} ${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')}:00 ${h < 12 ? 'AM' : 'PM'}`,
        (d, h, mi) => `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`,
        (d, h, mi) => `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')} ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00`,
        (d) => `${String(d.d).padStart(2, '0')}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.m - 1]}-${d.y}`,
        (d, h, mi) => Math.round((Date.UTC(d.y, d.m - 1, d.d) / DAY + 25569 + (h * 60 + mi) / 1440) * 1000) / 1000,
        (d) => `${d.y}${String(d.m).padStart(2, '0')}${String(d.d).padStart(2, '0')}`,
      ];
      const ENC = { cols: ['MRN', 'Encounter Date', 'Encounter Type'], rows: [] };
      mrns.slice(0, 24).forEach((m, k) => {
        const nEnc = i2(1, 6);
        for (let j = 0; j < nEnc; j++) { const ms = Date.UTC(2019, 0, 1) + i2(0, 2400) * DAY, x = new Date(ms); ENC.rows.push([m, p2(styles)({ y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() }, i2(7, 18), i2(0, 59)), p2(kinds)]); }
        if (k % 4 === 0) ENC.rows.push([m, p2(['12/31/9999', '9999-12-31 00:00:00', '12/31/9999 12:00:00 AM']), 'Scheduled visit']);
        if (k % 5 === 1) ENC.rows.push([m, `0${i2(1, 9)}/1${i2(0, 9)}/203${i2(0, 4)} 09:30 AM`, 'Scheduled visit']);
        if (k % 7 === 2) ENC.rows.push([m, '', p2(kinds)]);
      });
      ENC.rows.push([mrns[24], '12/31/9999', 'Scheduled visit'], [mrns[24], '', 'Telephone'], [mrns[25], 'pending', 'Office visit'], [mrns[3], 'see note', 'Telephone'], ['', '2024-05-02 10:00', 'Office visit']);
      tables['Encounters'] = ENC; }
    // Drug at event (Dec 20 2026): made-up stroke dates and messy medication orders (estrogen and aspirin), written by hand
    { const m = mrns;
      tables['Stroke events'] = { cols: ['MRN', 'Stroke Date'], rows: [[m[0], '2024-03-10'], [m[0], '2025-01-15'], [m[1], '06/01/2022'], [m[2], '2023-09-14'], [m[3], '2024-05-02'], [m[4], '2024-02-20'], [m[5], '2023-11-30'], [m[6], '2024-04-18'], [m[7], '2024-06-30'], [m[8], '2024-01-20'], [m[9], '2023-08-01'], [m[10], '2024-10-05'], [m[11], '2024-07-07'], [m[12], '2023-03-03'], [m[13], '2024-09-09'], [m[14], ''], ['', '2024-01-01']] };
      tables['Medication orders'] = { cols: ['MRN', 'Medication', 'Route', 'Order Status', 'Order Class', 'Start Date', 'End Date', 'Days Supply', 'Refills', 'Last Reviewed', 'Encounter Type'], rows: [
        [m[0], 'estradiol 1 mg tablet', 'Oral', 'Active', 'Outpatient', '2023-01-05', '', '', '', '2024-01-10', 'Office Visit'],
        [m[0], 'Aspirin 81 mg EC tablet', 'Oral', 'Active', 'Outpatient', '2020-05-01', '', '', '', '', 'Office Visit'],
        [m[1], 'Premarin 0.625 mg tablet', 'Oral', 'Discontinued', 'Outpatient', '01/01/2022', '03/31/2022', '', '', '', 'Office Visit'],
        [m[1], 'Premarin 0.625 mg tablet', 'Oral', 'Active', 'Outpatient', '04/15/2022', '07/15/2022', '', '', '', 'Office Visit'],
        [m[2], 'Yaz 3-0.02 mg tablet', 'Oral', 'Active', 'Outpatient', '2022-02-01', '9999-12-31', '', '', '', 'Office Visit'],
        [m[3], 'Estrace 0.1 mg/gram vaginal cream', 'Vaginal', 'Active', 'Outpatient', '2024-01-12', '', '', '', '', 'Office Visit'],
        [m[4], 'estrogen receptor assay', '', 'Completed', 'Outpatient', '2024-01-02', '', '', '', '', 'Office Visit'],
        [m[5], 'estradiol 0.05 mg/day patch', 'Transdermal', 'Cancelled', 'Outpatient', '2023-10-01', '', '', '', '', 'Office Visit'],
        [m[6], 'estradiol 1 mg tablet', 'Oral', 'Active', 'Inpatient', '2024-04-17 21:40', '', '', '', '', 'Emergency'],
        [m[7], 'conjugated estrogens 0.3 mg tablet', 'Oral', 'Discontinued', 'Outpatient', '2023-05-01', '2024-05-01', '', '', '', 'Office Visit'],
        [m[8], 'estradiol 2 mg tablet', 'Oral', 'Active', 'Historical Med', '2024-02-01', '', '', '', '2023-11-01', 'Office Visit'],
        [m[9], 'Activella 1-0.5 mg tablet', 'Oral', 'Active', 'Outpatient', '2023-02-01', '', 30, 2, '', 'Office Visit'],
        [m[10], 'Premarin 0.625 mg tablet', 'Oral', 'Active', 'Outpatient', '2023-12-01', '12/31/9999', '', '', '', 'Office Visit'],
        [m[11], 'estradiol 1 mg tablet', 'Oral', 'Discontinued', 'Outpatient', '2024-01-01', 'see note', '', '', '', 'Office Visit'],
        [m[13], 'Excedrin Migraine', 'Oral', 'Active', 'Outpatient', '2024-08-01', '', '', '', '', 'Office Visit'],
        [m[13], 'Excedrin PM', 'Oral', 'Active', 'Outpatient', '2024-08-01', '', '', '', '', 'Office Visit'],
        [m[13], '', 'Oral', 'Active', 'Outpatient', '2024-08-01', '', '', '', '', 'Office Visit'],
        ['', 'estradiol 1 mg tablet', 'Oral', 'Active', 'Outpatient', '2024-01-01', '', '', '', '', 'Office Visit'],
      ] }; }
    return { tables, start: 'Lab export' };
  };
  RT.SAMPLE_TEXT = {
    numcheck: 'Of 412 patients, 87/412 (21.1%) received anticoagulation and 61 of 412 (16.8%) had a history of stroke. Intracerebral hemorrhage occurred in 24 patients (5.8%). In adjusted analysis, anticoagulation was associated with ICH (aOR 2.41, 95% CI 1.12-5.18, p=0.24). Lobar microbleeds were associated with recurrence (HR 1.9, 95% CI 1.2 to 2.4, p < 0.001). Age was not associated (OR 1.02, 95% CI 0.98-1.06, p = 0.03). The median follow-up was 2.1 years. In the results, median follow-up was 2.4 years. Mortality was 112%. p = 0.000 for trend.',
    body: 'Cerebral amyloid angiopathy (CAA) is a common cause of lobar intracerebral hemorrhage (ICH) in older adults [1]. Cortical superficial siderosis (cSS) predicts recurrent ICH [2,3]. We reviewed MRI scans using SWI and recorded cerebral microbleeds (CMBs) [5]. Patients with CAA and cSS had higher rates of ICH than those without [4]. Anticoagulation (AC) was recorded at discharge. White matter hyperintensities (WMH) were graded with the Fazekas scale.',
    refs: '1. Charidimou A, Boulouis G, Gurol ME, et al. Emerging concepts in sporadic cerebral amyloid angiopathy. Brain. 2017;140(7):1829-1850. doi:10.1093/brain/awx047\n2. Charidimou A, Boulouis G, Greenberg SM, et al. Cortical superficial siderosis and bleeding risk in cerebral amyloid angiopathy. Neurology. 2019;93(24):e2192-e2202. doi:10.1212/WNL.0000000000008590.\n3. Wollenweber FA, Opherk C, Zedde M, et al. Prognostic relevance of cortical superficial siderosis in cerebral amyloid angiopathy. Neurology. 2019;92(8):e792-e801.\n4. Example A, Sample B. A made-up reference that is never cited. J Invented Res. 2020;1:1-2.\n5. Greenberg SM, Vernooij MW, Cordonnier C, et al. Cerebral microbleeds: a guide to detection and interpretation. Lancet Neurol. 2009;8(2):165-174. doi:\n6. Charidimou A, Boulouis G, Gurol ME, et al. Emerging concepts in sporadic cerebral amyloid angiopathy. Brain. 2017;140(7):1829-1850. doi:10.1093/brain/awx047',
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = RT;
})(typeof window !== 'undefined' ? window : globalThis);
