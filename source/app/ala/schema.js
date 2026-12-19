/* ALA (Aneurysm Longitudinal Analysis) — schema, versions and named states.
   Phase 1 covers import and cohort construction only: no aneurysm text reading, measurements,
   matching, growth, treatment or post-treatment logic lives in ALA yet.
   ALA is independent of every other clinical tool in TAL; it uses only TAL's general helpers
   (file reading, MRN text rule, date reader, SHA-256). Nothing here sends or stores data. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};

  const VERSION = { schema: '1.0.0', phase: 1, rules: 'ingest-1.2.1' }; // 1.2.1: modality column reading changed (fixes audit FA-9, FA-10; fix2 audit A N-8, C N3)

  // Explicit states. Missing never means negative; each state is shown and counted, never turned into 0 or "no".
  const DATE_STATE = { ok: 'ok', missing: 'missing', unreadable: 'unreadable', needsOrder: 'needs-order' };
  const MRN_STATE = { ok: 'ok', missing: 'missing', suspect: 'suspect' };
  const TEXT_STATE = { ok: 'ok', missing: 'missing' };
  const MODALITY = ['CTA', 'MRA', 'DSA', 'Other', 'Unknown'];
  const MODALITY_SOURCE = { column: 'column', inferred: 'inferred', none: 'none' };
  const DUP = { exact: 'exact', sameDayDifferentText: 'same-day-different-text', sameTextOtherDate: 'same-text-other-date', sameTextOtherPatient: 'same-text-other-patient' };

  // Every warning has a code, a level and a plain sentence. "error" rows cannot enter a patient timeline in order;
  // "warn" rows enter it and stay flagged for review; "info" rows are notes.
  const WARN = {
    mrn_missing: { level: 'error', text: 'MRN is blank, so the report cannot be given to a patient. It is listed under data quality and left out of patient timelines.' },
    mrn_scientific: { level: 'error', text: 'MRN looks like a number Excel shortened (for example 1.23E+07), so digits may be lost. It is left out of patient timelines until the source file is fixed.' },
    mrn_number_cell: { level: 'warn', text: 'MRN was stored as a number in Excel, so leading zeros, if there were any, are already gone.' },
    mrn_trailing_zero: { level: 'warn', text: 'MRN was typed with a trailing ".0" (for example "12345.0"). TAL drops it, so this report is matched with MRN "12345". Check that this is the same patient.' },
    mrn_unusual: { level: 'info', text: 'MRN contains spaces or punctuation. It is kept exactly as typed, so "123-45" and "12345" are different patients. This is a note, not a reason to review the report: many sites write MRNs with hyphens. Two MRNs that differ only in punctuation are flagged for review as possibly the same patient.' }, // Phase 7 C3
    mrn_near: { level: 'warn', text: 'Another MRN differs from this one only in leading zeros, case, spaces or punctuation. They are NOT merged; check whether they are the same patient.' },
    date_missing: { level: 'error', text: 'Exam date is blank. The report is kept, listed at the end of the patient timeline as undated, and not placed in date order.' },
    date_unreadable: { level: 'error', text: 'Exam date could not be read. The report is kept, listed as undated, and not placed in date order.' },
    date_misfit: { level: 'error', text: 'Exam date cannot exist in the day/month order chosen for this column (for example 13/02 read month first). It is treated as unreadable.' },
    date_two_digit_year: { level: 'warn', text: 'Exam date has a two-digit year; years 00-49 are read as 2000-2049 and 50-99 as 1950-1999.' },
    date_serial: { level: 'warn', text: 'Exam date was a plain number and was read as an Excel day number. Check it against the source file.' },
    date_future: { level: 'warn', text: 'Exam date is later than today.' },
    date_early: { level: 'warn', text: 'Exam date is before 1970.' },
    text_missing: { level: 'error', text: 'Report text is blank. The row is kept and counted but has nothing to read.' },
    text_short: { level: 'warn', text: 'Report text is very short (under 20 characters).' },
    text_excel_limit: { level: 'warn', text: 'Report text is exactly 32,767 characters, the most an Excel cell holds, so it may have been cut off in the source file.' },
    modality_unknown: { level: 'info', text: 'Modality is unknown: no modality column value and no single clear modality name in the report.' },
    modality_other: { level: 'info', text: 'Modality column value is not CTA, MRA or DSA. The value is kept as typed and the exam is marked Other.' },
    modality_conflict_text: { level: 'info', text: 'More than one modality name appears in the modality value or in the report text (for example "CTA + DSA"), so the modality is Unknown and the exam is not compared with a single modality.' },
    dup_exact: { level: 'warn', text: 'Exact duplicate: same patient, same exam date and the same report text (ignoring spacing) as an earlier row. Both rows are kept; the duplicate is not counted as a separate exam.' },
    dup_modality_conflict: { level: 'warn', text: 'Same patient, exam date and report text as another row, but the modality differs between the two rows. The later row is still treated as an exact duplicate and not counted twice; check which modality is right.' },
    dup_same_day: { level: 'warn', text: 'Same patient and exam date as another report with different text (an addendum, a second exam that day, or a corrected report). Both are kept and counted; review which applies.' },
    dup_text_other_date: { level: 'warn', text: 'Same patient and same report text as a report on another date. A copied report or a date error is possible; both are kept.' },
    dup_text_other_patient: { level: 'error', text: 'The same report text appears under another MRN. A report filed to the wrong patient is possible; both are kept and flagged.' },
    source_identical: { level: 'warn', text: 'This sheet has exactly the same content as a sheet already loaded.' },
  };

  // Columns a mapping must name. Modality is optional.
  const FIELDS = [
    { key: 'mrn', label: 'MRN', required: true },
    { key: 'date', label: 'Exam date', required: true },
    { key: 'report', label: 'Report text', required: true },
    { key: 'modality', label: 'Modality', required: false },
  ];

  // Checks one mapping against the columns of its sheet. Returns a list of plain-language problems (empty when valid).
  function checkMapping(cols, mapping) {
    const out = []; const m = mapping || {}; const used = new Map();
    for (const f of FIELDS) {
      const c = m[f.key];
      if (c == null || c === '') { if (f.required) out.push(`Choose the ${f.label} column.`); continue; }
      if (!cols.includes(c)) { out.push(`The ${f.label} column "${c}" is not in this sheet.`); continue; }
      if (used.has(c)) out.push(`"${c}" is chosen for both ${used.get(c)} and ${f.label}.`); else used.set(c, f.label);
    }
    return out;
  }

  // Phase 7 C9, fixes audit FC-9: the one list of every module version in this build, used by the export, the
  // validation results and the data-quality file (it reads each module's VERSION when it is called)
  const VERSION_MODULES = ['ingest', 'validate', 'cohort', 'text', 'anatomy', 'context', 'entities', 'measure', 'statements', 'extract', 'match', 'timeline', 'treatment', 'posttreat', 'pretreat', 'review', 'stats', 'pseudo', 'exporter', 'reference'];
  function allVersions() {
    const V = { schema: VERSION.schema, 'ingest rules': VERSION.rules };
    for (const n of VERSION_MODULES) { const m = ALA[n]; if (!m || m.VERSION == null) continue; const v = m.VERSION; V[n] = typeof v === 'object' ? (v.extract || v.rules || JSON.stringify(v)) : String(v); }
    return V;
  }
  const versionText = () => Object.entries(allVersions()).map(([n, v]) => `${n} ${v}`).join('; ');
  const api = { VERSION, allVersions, versionText, DATE_STATE, MRN_STATE, TEXT_STATE, MODALITY, MODALITY_SOURCE, DUP, WARN, FIELDS, checkMapping,
    level: (code) => (WARN[code] ? WARN[code].level : 'warn'), warnText: (code) => (WARN[code] ? WARN[code].text : code) };
  ALA.schema = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
