/* Made-up sample data. Every MRN, date and value here is invented. */
(function (root) {
  function makeSample() {
    let a = 20251215;
    const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const DAY = 86400000;
    const D = (y, m, d) => Date.UTC(y, m - 1, d);
    const pad = (n) => String(n).padStart(2, '0');
    const usText = (ms) => { const x = new Date(ms); let h = x.getUTCHours(); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${pad(x.getUTCMonth() + 1)}/${pad(x.getUTCDate())}/${x.getUTCFullYear()} ${pad(h)}:${pad(x.getUTCMinutes())} ${ap}`; };
    const date = (ms) => (rnd() < 0.15 ? usText(ms) : { d: ms, t: true });

    const labs = [['MRN', 'Lab Name', 'Result Value', 'Reference Range', 'Units', 'Result Date']];
    const demo = [['MRN', 'Birth Date', 'Sex']];
    const mri = [['MRN', 'MRI Date']];
    const N = 36;
    const mrns = Array.from({ length: N }, (_, i) => String(99000100 + i * 7));
    const tests = [
      { names: ['PLATELET COUNT', 'Platelets'], range: '150-450', base: () => ri(90, 380), units: ['x10(3)/mcL', 'K/uL', '10^9/L'] },
      { names: ['CREATININE, SERUM'], range: '0.59 - 1.04', base: () => +(0.6 + rnd() * 1.4).toFixed(2), units: ['mg/dL'] },
      { names: ['HEMOGLOBIN'], range: '11.6-15.0', base: () => +(9 + rnd() * 7).toFixed(1), units: ['g/dL'] },
      { names: ['INR'], range: '0.9-1.1', base: () => +(0.9 + rnd() * 2).toFixed(1), units: [''] },
      { names: ['POTASSIUM'], range: '3.6-5.2', base: () => +(3.4 + rnd() * 1.8).toFixed(1), units: ['mmol/L', 'mEq/L', 'meq/l'] },
      { names: ['SODIUM, SERUM'], range: '135-145', base: () => ri(129, 146), units: ['mmol/L', 'mEq/L', 'mmol/l'] },
      { names: ['GLUCOSE'], range: '70-140', base: () => ri(72, 210), units: ['mg/dL', 'mg per dl', 'mg/dl'] },
    ];
    const starts = [];
    mrns.forEach((m, i) => {
      const start = D(2023, 1, 1) + ri(0, 900) * DAY;
      starts.push(start);
      const age = i === 20 ? 16 : ri(28, 88);
      if (i !== 21) demo.push([m, { d: start - age * 365.25 * DAY - ri(0, 300) * DAY }, i === 22 ? '' : pick(['F', 'M', 'Female', 'Male'])]);
      // the anchor sheet: one MRI date per patient, a second one for some
      if (i < 32) {
        mri.push([m, rnd() < 0.2 ? usText(start).slice(0, 10) : { d: start + ri(7, 18) * 3600000, t: true }]);
        if (i % 5 === 4) mri.push([m, { d: start + ri(40, 200) * DAY + 9 * 3600000, t: true }]);
      }
      if (i >= 34) return; // two patients with no labs at all
      for (const t of tests) {
        const k = ri(3, 7);
        for (let j = 0; j < k; j++) {
          const off = j === 0 && rnd() < 0.8 ? ri(-60, 45) : ri(-200, 200);
          const when = start + off * DAY + ri(6, 20) * 3600000 + ri(0, 59) * 60000;
          let unit = pick(t.units), val = t.base();
          labs.push([m, pick(t.names), val, t.range, unit, date(when)]);
        }
      }
    });
    // messy rows, written the way exports often look
    const near = (i, off, h) => ({ d: starts[i] + off * DAY + (h || 8) * 3600000 + 30 * 60000, t: true });
    labs.push(
      [mrns[0], 'PLATELET COUNT', 245000, '150000-450000', '/uL', near(0, -2)],
      [mrns[1], 'PLATELET COUNT', 231000, '150-450', 'K/uL', near(1, -1)],
      [mrns[2], 'CREATININE, SERUM', 97, '0.59 - 1.04', 'mg/dL', near(2, 1)],
      [mrns[3], 'CREATININE, SERUM', 88, '53-92', 'umol/L', near(3, 0)],
      [mrns[4], 'HEMOGLOBIN', 128, '116-150', 'g/L', near(4, -3)],
      [mrns[5], 'HEMOGLOBIN', 131, '11.6-15.0', 'g/dL', near(5, 2)],
      [mrns[6], 'CREATININE, SERUM', '<0.20', '0.59 - 1.04', 'mg/dL', near(6, 0)],
      [mrns[7], 'POTASSIUM', 'Hemolyzed', '3.6-5.2', 'mmol/L', near(7, 0)],
      [mrns[8], 'POTASSIUM', '5.9 H', '3.6-5.2', 'mmol/L', near(8, 1)],
      [mrns[9], 'INR', '>8.0', '0.9-1.1', '', near(9, 3)],
      [mrns[10], 'PLATELET COUNT', 'See comment', '150-450', 'K/uL', near(10, 0)],
      [mrns[11], 'PLATELET COUNT', 'QNS', '150-450', 'K/uL', near(11, -1)],
      [mrns[12], 'HEMOGLOBIN', '12,4', '11.6-15.0', 'g/dL', near(12, -1)],
      [mrns[13], 'Platelets', '1,250', '150-450', 'K/uL', near(13, 0)],
      [mrns[14], 'CREATININE, SERUM', 1.1, '0.59 - 1.04', 'mg/dL', 'pending'],
      [mrns[15], 'INR', 1.3, '0.9-1.1', 'secs', near(15, 0)],
      ['', 'HEMOGLOBIN', 13.2, '11.6-15.0', 'g/dL', near(16, 0)],
      [mrns[18], 'CREATININE, SERUM', 88, '53-92', 'umol/L', near(18, -1, 9)],
      [mrns[18], 'CREATININE, SERUM', 1.0, '0.59 - 1.04', 'mg/dL', near(18, -1, 9)],
      [mrns[19], 'POTASSIUM', 'Called to Dr Smith at 555-0142', '3.6-5.2', 'mmol/L', near(19, 0)],
      [mrns[23], 'CREATININE, SERUM', 1.1, '53-92', 'mg/dL', near(23, -1)],
      [mrns[24], 'Vitamin K1', 0.4, '0.1-2.2', 'ng/mL', near(24, -2)],
      [mrns[25], 'Sodium, urine random', 42, '', 'mmol/L', near(25, 0)],
      [mrns[26], 'CREATININE, SERUM', 0.9, '0.59 - 1.04', 'mg/dL', near(26, 0, 7)],
      [mrns[26], 'CREATININE, SERUM', 1.3, '0.59 - 1.04', 'mg/dL', near(26, 1, 9)],
      [mrns[26], 'CREATININE, SERUM', 1.9, '0.59 - 1.04', 'mg/dL', near(26, 3, 9)],
      [mrns[27], 'PLATELET COUNT', 260, '150-450', 'K/uL', near(27, 0, 7)],
      [mrns[27], 'PLATELET COUNT', 110, '150-450', 'K/uL', near(27, 6, 7)],
      // values that cannot be real, and units typed in different ways
      [mrns[28], 'PLATELET COUNT', 1000000, '150-450', 'K/uL', near(28, -1)],
      [mrns[29], 'GLUCOSE', 2000000, '70-140', 'mg/dL', near(29, 0)],
      [mrns[30], 'SODIUM, SERUM', 1400, '135-145', 'mmol/L', near(30, 2)],
      [mrns[29], 'CREATININE, SERUM', 79, '53-92', 'micromol/L', near(29, -5)],
      [mrns[30], 'CREATININE, SERUM', 0.8, '0.59 - 1.04', 'mg/dll', near(30, -4)],
      [mrns[31], 'PLATELET COUNT', 210, '150-450', 'thou/cu mm', near(31, -2)],
      [mrns[28], 'GLUCOSE', 6.1, '3.9-7.8', 'mmol/L', near(28, 1)],
    );
    // exact duplicates (same draw entered twice)
    for (let i = 1; i <= 6; i++) labs.push(labs[i * 9].slice());
    // a same-time conflict
    labs.push([mrns[17], 'HEMOGLOBIN', 10.1, '11.6-15.0', 'g/dL', near(17, -1)], [mrns[17], 'HEMOGLOBIN', 10.6, '11.6-15.0', 'g/dL', near(17, -1)]);
    // an anchor row for a patient who has no labs, and one unreadable date
    mri.push(['99009999', { d: D(2024, 5, 2) + 10 * 3600000, t: true }], ['99009992', 'unknown']);
    // shuffle lab rows, keep header
    const body = labs.slice(1);
    for (let i = body.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [body[i], body[j]] = [body[j], body[i]]; }
    return { Labs: [labs[0], ...body], Radiology: mri, Demographics: demo };
  }
  // turn {d: ms} markers into Excel serial numbers, as SheetJS would read them
  const materialize = (aoa) => aoa.map((r) => r.map((c) => (c && typeof c === 'object' && 'd' in c ? (c.d == null ? '' : c.d / 86400000 + 25569) : c)));
  if (typeof module !== 'undefined' && module.exports) module.exports = { makeSample, materialize };
  else { root.makeSample = makeSample; root.materialize = materialize; }
})(typeof window !== 'undefined' ? window : globalThis);
