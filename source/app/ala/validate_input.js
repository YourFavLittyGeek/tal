/* ALA input checks: near-identical MRNs, duplicate reports and the data-quality summary.
   Nothing is removed or merged here. Duplicates are linked and flagged; an exact duplicate (same patient,
   same exam day, same text ignoring spacing) is kept in the timeline but not counted as a second exam.
   The summary holds counts and spreadsheet row numbers only, never MRNs or report text, so it can be saved. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const SCH = ALA.schema || (isNode ? require('./schema.js') : null);

  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
  const normText = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const nearKey = (m) => String(m).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^0+(?=.)/, '');
  const OTHER_PATIENT_MIN = 200; // shorter texts (e.g. "No aneurysm.") can be identical for different patients by chance
  const add = (r, code) => { if (!r.warnings.includes(code)) r.warnings.push(code); };
  const link = (r, kind, ids) => { for (const id of ids) if (id !== r.reportId && !r.related.some((x) => x.kind === kind && x.reportId === id)) r.related.push({ kind, reportId: id }); };
  const byLoad = (a, b) => a.loadOrder - b.loadOrder;
  // modality as compared between exact duplicates: CTA, MRA, DSA, Unknown, or Other with the value as typed
  const modKey = (r) => (r.modality === 'Other' ? 'Other:' + String(r.modalityRaw == null ? '' : r.modalityRaw).trim().toLowerCase() : r.modality);

  // Changes the reports in place (warnings, duplicateOf, related) and returns what it found.
  function check(reports) {
    const ok = reports.filter((r) => r.mrnState === 'ok');
    // 1. MRNs that differ only in leading zeros, case, spaces or punctuation: flagged, never merged
    const near = new Map();
    for (const r of ok) { const k = nearKey(r.mrn); if (!near.has(k)) near.set(k, new Set()); near.get(k).add(r.mrn); }
    const nearGroups = [...near.values()].filter((s) => s.size > 1).map((s) => [...s]);
    const inNear = new Set(nearGroups.flat());
    for (const r of ok) if (inNear.has(r.mrn)) add(r, 'mrn_near');

    const withText = ok.filter((r) => r.textState === 'ok');
    // 2. exact duplicates: same MRN, same readable exam day, same text ignoring spacing. The first loaded row is the original.
    const exact = new Map(); let modalityConflicts = 0;
    for (const r of withText.filter((x) => x.dateState === 'ok').sort(byLoad)) {
      const k = r.mrn + '\u0000' + r.date + '\u0000' + normText(r.text);
      const first = exact.get(k);
      if (first) {
        r.duplicateOf = first.reportId; r.dupKind = SCH.DUP.exact; add(r, 'dup_exact'); link(r, SCH.DUP.exact, [first.reportId]); link(first, SCH.DUP.exact, [r.reportId]);
        if (modKey(r) !== modKey(first)) { add(r, 'dup_modality_conflict'); add(first, 'dup_modality_conflict'); modalityConflicts++; }
      } else exact.set(k, r);
    }
    const counted = withText.filter((r) => !r.duplicateOf);
    // 3. same patient and day, different text
    const day = new Map();
    for (const r of counted.filter((x) => x.dateState === 'ok')) { const k = r.mrn + '\u0000' + r.date; (day.get(k) || day.set(k, []).get(k)).push(r); }
    let sameDayGroups = 0;
    for (const g of day.values()) if (g.length > 1) { sameDayGroups++; for (const r of g) { add(r, 'dup_same_day'); link(r, SCH.DUP.sameDayDifferentText, g.map((x) => x.reportId)); } }
    // 4. same patient and text, another date (or a date that could not be read)
    const txt = new Map();
    for (const r of counted) { const k = r.mrn + '\u0000' + normText(r.text); (txt.get(k) || txt.set(k, []).get(k)).push(r); }
    let otherDateGroups = 0;
    for (const g of txt.values()) if (g.length > 1) { otherDateGroups++; for (const r of g) { add(r, 'dup_text_other_date'); link(r, SCH.DUP.sameTextOtherDate, g.map((x) => x.reportId)); } }
    // 5. the same long text under different MRNs: possible misfiled report
    const across = new Map();
    for (const r of withText) { const n = normText(r.text); if (n.length < OTHER_PATIENT_MIN) continue; (across.get(n) || across.set(n, []).get(n)).push(r); }
    let otherPatientGroups = 0;
    for (const g of across.values()) { const m = new Set(g.map((x) => x.mrn)); if (m.size > 1) { otherPatientGroups++; for (const r of g) { add(r, 'dup_text_other_patient'); link(r, SCH.DUP.sameTextOtherPatient, g.filter((x) => x.mrn !== r.mrn).map((x) => x.reportId)); } } }
    return { nearGroups: nearGroups.length, sameDayGroups, otherDateGroups, otherPatientGroups, exactDuplicates: reports.filter((r) => r.dupKind === SCH.DUP.exact).length, modalityConflicts };
  }

  // Data-quality summary for the page and for saving: counts, reasons and row numbers. No MRN, no report text.
  function summary(sources, include, reports, cohort, found) {
    const count = (f) => reports.filter(f).length;
    const used = sources.filter((s) => include[s.sourceId] !== false);
    const codes = {}; for (const r of reports) for (const w of r.warnings) codes[w] = (codes[w] || 0) + 1;
    const modality = {}; for (const r of reports) { const k = `${r.modality} (${r.modalitySource})`; modality[k] = (modality[k] || 0) + 1; }
    const ms = reports.filter((r) => r.dateState === 'ok').map((r) => r.dateMs);
    const exclusions = [];
    for (const r of reports) {
      let reason = null;
      if (r.mrnState !== 'ok') reason = r.mrnState === 'missing' ? 'MRN missing: not given to any patient' : 'MRN unreadable (Excel number format): not given to any patient';
      else if (r.dateState !== 'ok') reason = r.dateState === 'missing' ? 'Exam date missing: kept as undated, not placed in date order' : 'Exam date unreadable: kept as undated, not placed in date order';
      else if (r.textState !== 'ok') reason = 'Report text blank: kept in the timeline but not counted as an exam';
      else if (r.dupKind === 'exact') reason = 'Exact duplicate: kept in the timeline but not counted as a second exam';
      if (reason) exclusions.push({ reason, source: r.sourceLabel, excelRow: r.excelRow, reportId: r.reportId });
    }
    const reasons = {}; for (const x of exclusions) reasons[x.reason] = (reasons[x.reason] || 0) + 1;
    const issues = reports.filter((r) => r.warnings.some((w) => SCH.level(w) !== 'info')).map((r) => ({ source: r.sourceLabel, excelRow: r.excelRow, reportId: r.reportId, codes: r.warnings.filter((w) => SCH.level(w) !== 'info') }));
    const per = cohort ? cohort.patients.map((p) => p.nExams) : [];
    const sorted = [...per].sort((a, b) => a - b); const med = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : null;
    return {
      version: SCH.VERSION,
      sources: { loaded: sources.length, used: used.length, list: sources.map((s) => ({ label: s.label, fileSha256: s.fileSha256, sheet: s.sheet, headerRow: s.headerRow, headerless: !!s.headerless, encoding: s.encoding || '', rows: s.rows.length, blankRowsSkipped: s.blankRows, used: include[s.sourceId] !== false })) },
      reports: reports.length,
      mrn: { ok: count((r) => r.mrnState === 'ok'), missing: count((r) => r.mrnState === 'missing'), unreadable: count((r) => r.mrnState === 'suspect'), nearGroups: found ? found.nearGroups : 0 },
      dates: { ok: ms.length, missing: count((r) => r.dateState === 'missing'), unreadable: count((r) => r.dateState === 'unreadable'), first: ms.length ? isoDay(ms.reduce((a, b) => (b < a ? b : a))) : '', last: ms.length ? isoDay(ms.reduce((a, b) => (b > a ? b : a))) : '' },
      text: { ok: count((r) => r.textState === 'ok'), missing: count((r) => r.textState === 'missing') },
      modality,
      duplicates: found ? { exact: found.exactDuplicates, modalityConflicts: found.modalityConflicts || 0, sameDayGroups: found.sameDayGroups, sameTextOtherDateGroups: found.otherDateGroups, sameTextOtherPatientGroups: found.otherPatientGroups } : null,
      patients: cohort ? { total: cohort.patients.length, withTwoOrMoreExams: cohort.patients.filter((p) => p.nExams >= 2).length, withOneExam: cohort.patients.filter((p) => p.nExams === 1).length, withNoCountedExam: cohort.patients.filter((p) => p.nExams === 0).length, examsPerPatient: per.length ? { min: sorted[0], median: med, max: sorted[sorted.length - 1] } : null } : null,
      codes, exclusionReasons: reasons, exclusions, issues,
    };
  }

  // The summary as sheets for saving. Holds counts, reasons, file names and spreadsheet row numbers; no MRN and no report text.
  function qualityTables(q, plans) {
    const T = (cols, rows) => ({ cols, rows });
    const rows = [
      ['ALA version', ALA.schema && ALA.schema.versionText ? ALA.schema.versionText() : `schema ${q.version.schema}, rules ${q.version.rules}`], // fixes audit FC-9: every module version, as in the export
      ['Contents', 'Counts, reasons, file and sheet names and spreadsheet row numbers. No MRN column and no report text; a file or sheet name is copied as it is, so it can hold an MRN if the file was named with one.'],
      ['Sheets loaded', q.sources.loaded], ['Sheets used', q.sources.used], ['Reports (rows) read', q.reports],
      ['MRN usable', q.mrn.ok], ['MRN missing', q.mrn.missing], ['MRN unreadable (Excel number format)', q.mrn.unreadable], ['Groups of MRNs that differ only in zeros, case or punctuation (not merged)', q.mrn.nearGroups],
      ['Exam date readable', q.dates.ok], ['Exam date missing', q.dates.missing], ['Exam date unreadable', q.dates.unreadable], ['Earliest exam date', q.dates.first], ['Latest exam date', q.dates.last],
      ['Report text present', q.text.ok], ['Report text blank', q.text.missing],
    ];
    if (q.duplicates) rows.push(['Exact duplicates (kept, not counted as exams)', q.duplicates.exact], ['Exact duplicates whose modality differs from the original', q.duplicates.modalityConflicts], ['Same patient and day, different text (groups)', q.duplicates.sameDayGroups], ['Same patient and text, another date (groups)', q.duplicates.sameTextOtherDateGroups], ['Same long text under different MRNs (groups)', q.duplicates.sameTextOtherPatientGroups]);
    if (q.patients) { rows.push(['Patients', q.patients.total], ['Patients with 2 or more counted exams', q.patients.withTwoOrMoreExams], ['Patients with 1 counted exam', q.patients.withOneExam], ['Patients with no counted exam', q.patients.withNoCountedExam]); if (q.patients.examsPerPatient) rows.push(['Counted exams per patient (min / median / max)', `${q.patients.examsPerPatient.min} / ${q.patients.examsPerPatient.median} / ${q.patients.examsPerPatient.max}`]); }
    const out = [{ name: 'Summary', table: T(['Item', 'Value'], rows) }];
    out.push({ name: 'Modality', table: T(['Modality (how it was found)', 'Reports'], Object.entries(q.modality)) });
    if (plans) out.push({ name: 'Date order', table: T(['Sheet', 'Date column', 'Day/month order used', 'How it was decided'], Object.values(plans).map((p) => [p.sourceLabel, p.column, p.order === 'dmy' ? 'day first' : 'month first', p.how])) });
    out.push({ name: 'Not counted', table: T(['Sheet', 'Spreadsheet row', 'Report ID', 'Reason'], q.exclusions.map((x) => [x.source, x.excelRow, x.reportId, x.reason])) });
    out.push({ name: 'Rows to check', table: T(['Sheet', 'Spreadsheet row', 'Report ID', 'Warning codes', 'Warnings'], q.issues.map((x) => [x.source, x.excelRow, x.reportId, x.codes.join(', '), x.codes.map((c) => SCH.warnText(c)).join(' | ')])) });
    out.push({ name: 'Warning types', table: T(['Code', 'Level', 'Meaning', 'Reports'], Object.entries(SCH.WARN).map(([c, w]) => [c, w.level, w.text, q.codes[c] || 0])) });
    out.push({ name: 'Sheets', table: T(['File and sheet', 'File SHA-256', 'Sheet', 'Header row', 'Text encoding', 'Data rows', 'Blank rows skipped', 'Used'], q.sources.list.map((s) => [s.label, s.fileSha256 || '', s.sheet, s.headerless ? 'none (first row read as data)' : s.headerRow, s.encoding || '', s.rows, s.blankRowsSkipped, s.used ? 'yes' : 'no'])) });
    return out;
  }

  const api = { check, summary, qualityTables, normText, nearKey, OTHER_PATIENT_MIN };
  ALA.validate = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
