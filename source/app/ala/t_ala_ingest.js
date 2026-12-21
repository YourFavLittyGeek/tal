// ALA Phase 1 tests: import, provenance, MRNs, dates, modality, duplicates, patient grouping, data-quality summary.
// Made-up data only (SYN patient numbers, invented text). Run from source/app: node ala/t_ala_ingest.js
const path = require('path'), fs = require('fs');
const RT = require('../core.js');
const XLSX = require('../vendor/xlsx.full.min.js');
const TalRead = require('../reader.js');
const SCH = require('./schema.js'), ING = require('./ingest.js'), VAL = require('./validate_input.js'), COH = require('./cohort.js');
const crypto = require('crypto');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const TODAY = Date.UTC(2026, 11, 17);
const fileOf = (name, content) => ({ name, size: content.length, sha256: crypto.createHash('sha256').update(content).digest('hex') });
const book1 = (aoa, sheet = 'Sheet1') => ({ order: [sheet], sheets: { [sheet]: { rows: aoa, offset: 0 } } });
const HDR = ['MRN', 'Exam Date', 'Report'];
const T = (n) => `SYNTHETIC report text number ${n}, invented for testing the import step only.`;
// one-sheet set-up: rows -> { sources, mapping, result, found, cohort, quality }
function run(aoa, opts) {
  const o = opts || {};
  const srcs = ING.sourcesFromBook(book1(aoa, o.sheet), fileOf(o.name || 'SYN-a.xlsx', JSON.stringify(aoa)));
  const mappings = {}, include = {}; for (const s of srcs) { mappings[s.sourceId] = Object.assign(ING.guessMapping(s.cols, s.rows), o.map || {}); include[s.sourceId] = true; }
  const res = ING.buildReports(srcs, { mappings, include, dateAnswers: o.dateAnswers || {}, dateOrder: o.dateOrder, today: TODAY });
  if (!res.ok) return { srcs, mappings, include, res };
  const found = VAL.check(res.reports); const cohort = COH.build(res.reports); const quality = VAL.summary(srcs, include, res.reports, cohort, found);
  return { srcs, mappings, include, res, found, cohort, quality, reports: res.reports, pat: (m) => cohort.patients.find((p) => p.mrn === m) };
}

console.log('--- Patient grouping: several reports for one MRN, in date order ---');
{
  const r = run([HDR, ['SYN1', '2021-09-20', T(3)], ['SYN1', '2019-03-02', T(1)], ['SYN1', '2020-04-12', T(2)]]);
  const p = r.pat('SYN1');
  ok(r.cohort.patients.length === 1 && p.nReports === 3 && p.nExams === 3, 'three reports, one patient, three exams');
  ok(eq(p.timeline.map((e) => e.date), ['2019-03-02', '2020-04-12', '2021-09-20']), 'timeline sorted by exam date, not by row order');
  ok(eq(p.timeline.map((e) => e.examNo), [1, 2, 3]), 'exam numbers 1, 2, 3');
  ok(eq(p.timeline.map((e) => e.daysFromFirst), [0, 407, 933]) && eq(p.timeline.map((e) => e.daysFromPrevious), [null, 407, 526]), 'days from first and since previous exam');
  ok(p.firstDate === '2019-03-02' && p.lastDate === '2021-09-20' && p.spanDays === 933, 'first, last and span');
  ok(eq(p.timeline.map((e) => r.cohort.byId.get(e.reportId).excelRow), [3, 4, 2]), 'each timeline entry keeps its spreadsheet row');
}

console.log('--- Patient grouping: different patients stay apart ---');
{
  const r = run([HDR, ['SYN1', '2020-01-01', T(1)], ['SYN2', '2020-01-01', T(1)], ['SYN3', '2021-01-01', T(2)], ['SYN2', '2022-01-01', T(3)]]);
  ok(eq(r.cohort.patients.map((p) => [p.mrn, p.nExams]), [['SYN1', 1], ['SYN2', 2], ['SYN3', 1]]), 'three patients with 1, 2 and 1 exams');
  ok(r.quality.patients.total === 3 && r.quality.patients.withTwoOrMoreExams === 1 && r.quality.patients.withOneExam === 2, 'patient counts count each patient once');
  ok(!r.pat('SYN1').timeline[0].sameDay, 'same date in two different patients is not a same-day pair');
}

console.log('--- Patient grouping: missing MRN ---');
{
  const r = run([HDR, ['', '2020-01-01', T(1)], [null, '2020-01-02', T(2)], ['   ', '2020-01-03', T(3)], ['SYN1', '2020-01-04', T(4)]]);
  ok(r.cohort.patients.length === 1 && r.cohort.unassigned.length === 3, 'three blank MRNs are not given to any patient');
  ok(r.cohort.unassigned.every((u) => u.reason === 'MRN missing'), 'each carries the reason "MRN missing"');
  ok(r.quality.mrn.missing === 3 && r.quality.exclusionReasons['MRN missing: not given to any patient'] === 3, 'data-quality report counts them with a reason');
  ok(r.reports.filter((x) => x.mrnState === 'missing').every((x) => x.warnings.includes('mrn_missing') && x.text.length > 0), 'their reports are kept with text and a warning');
}

console.log('--- MRN rule (TAL convention) ---');
{
  const r = run([HDR, ['000123', '2020-01-01', T(1)], ['123', '2020-02-01', T(2)], [123, '2020-03-01', T(3)], ['SYN7.0', '2020-01-01', T(4)], ['12345.0', '2020-01-01', T(5)], ['syn9', '2020-01-01', T(6)], ['SYN9', '2020-01-01', T(7)], ['1.23457E+11', '2020-01-01', T(8)], [1.5, '2020-01-01', T(9)], ['  SYN10 ', '2020-01-01', T(10)], ['12-34', '2020-01-01', T(11)]]);
  const m = r.cohort.patients.map((p) => p.mrn);
  ok(m.includes('000123') && m.includes('123'), 'leading zeros kept: "000123" and "123" are different patients');
  ok(r.pat('123').nReports === 2, 'text "123" and number 123 are the same MRN');
  ok(r.reports[2].warnings.includes('mrn_number_cell'), 'MRN stored as a number is flagged (leading zeros may be lost)');
  ok(r.reports[0].warnings.includes('mrn_near') && r.reports[1].warnings.includes('mrn_near'), 'MRNs differing only in leading zeros are flagged, not merged');
  ok(m.includes('12345') && m.includes('SYN7.0'), 'trailing ".0" dropped on digits only');
  ok(m.includes('syn9') && m.includes('SYN9') && r.reports[5].warnings.includes('mrn_near'), 'case kept: "syn9" and "SYN9" stay apart and are flagged');
  ok(r.reports[7].mrnState === 'suspect' && r.reports[8].mrnState === 'suspect' && r.cohort.unassigned.length === 2, 'scientific-notation and fractional MRNs are unreadable and not grouped');
  ok(m.includes('SYN10'), 'spaces around an MRN are trimmed');
  ok(r.reports[10].warnings.includes('mrn_unusual'), 'MRN with punctuation is kept as typed and flagged');
}

console.log('--- Duplicate reports ---');
{
  const long = 'SYNTHETIC long report. ' + 'Invented sentence for testing duplicate checks across patients. '.repeat(5);
  const r = run([HDR,
    ['SYN1', '2020-05-01', 'SYNTHETIC CTA report A, invented.'],
    ['SYN1', '2020-05-01', '  SYNTHETIC   CTA report A,\ninvented.  '], // exact duplicate apart from spacing
    ['SYN1', '2020-05-01', 'SYNTHETIC DSA report B, invented, same day.'], // same day, other text
    ['SYN1', '2021-05-01', 'SYNTHETIC CTA report A, invented.'], // same text, other date
    ['SYN2', '2020-06-01', long], ['SYN3', '2020-06-01', long], // long text under two MRNs
    ['SYN4', '2020-06-01', 'SYNTHETIC: no aneurysm.'], ['SYN5', '2020-06-01', 'SYNTHETIC: no aneurysm.'], // short identical text
  ]);
  const R = r.reports;
  ok(R[1].duplicateOf === R[0].reportId && R[1].dupKind === 'exact' && !R[0].duplicateOf, 'second identical row (spacing ignored) is an exact duplicate of the first');
  ok(R[1].text === '  SYNTHETIC   CTA report A,\ninvented.  ', 'the duplicate keeps its own text unchanged');
  const p = r.pat('SYN1');
  ok(p.nReports === 4 && p.nExams === 3 && p.nExactDuplicates === 1, 'duplicate stays in the timeline but is not counted as an exam');
  ok(R[0].warnings.includes('dup_same_day') && R[2].warnings.includes('dup_same_day') && !R[1].warnings.includes('dup_same_day'), 'same day, different text: both flagged and both counted');
  ok(p.timeline.filter((e) => e.sameDay).length === 2, 'timeline marks the same-day pair');
  ok(R[3].warnings.includes('dup_text_other_date') && R[0].warnings.includes('dup_text_other_date'), 'same text on another date is flagged');
  ok(R[4].warnings.includes('dup_text_other_patient') && R[5].warnings.includes('dup_text_other_patient'), 'same long text under two MRNs is flagged');
  ok(!R[6].warnings.includes('dup_text_other_patient'), `short identical text (under ${VAL.OTHER_PATIENT_MIN} characters) under two MRNs is not flagged`);
  ok(r.quality.duplicates.exact === 1 && r.quality.duplicates.sameDayGroups === 1, 'data-quality counts');
  ok(R[0].related.some((x) => x.kind === 'exact' && x.reportId === R[1].reportId), 'original links to its duplicate');
}

console.log('--- Multiple Excel files (real .xlsx bytes through TAL\'s reader) ---');
{
  const mk = (sheets) => { const wb = XLSX.utils.book_new(); for (const [name, aoa] of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), name); return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); };
  const bufA = mk([['Reports', [['SYNTHETIC export, made up'], [], ['MRN', 'Exam Date', 'Modality', 'Report'], ['SYN1', new Date(Date.UTC(2020, 3, 12)), 'CTA', '  SYNTHETIC text kept as typed\n  with two lines  '], [], ['007', '2021-01-02', 'MRA', T(2)]]], ['Notes', [['Some notes'], ['only words here']]]]);
  const bufB = mk([['Export', [['Patient ID', 'Date of Study', 'Narrative'], ['SYN1', '05/02/2023', T(3)], ['7', '07/08/2021', T(4)]]]]);
  const read = (buf) => TalRead.readBuffer(XLSX, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { mode: 'iso' });
  const fA = { name: 'SYN-A.xlsx', size: bufA.length, sha256: crypto.createHash('sha256').update(bufA).digest('hex') };
  const fB = { name: 'SYN-B.xlsx', size: bufB.length, sha256: crypto.createHash('sha256').update(bufB).digest('hex') };
  const srcs = [...ING.sourcesFromBook(read(bufA), fA), ...ING.sourcesFromBook(read(bufB), fB)];
  ok(srcs.length === 3 && srcs[0].label === 'SYN-A.xlsx · Reports' && srcs[2].label === 'SYN-B.xlsx', 'one source per sheet, labelled by file and sheet');
  ok(srcs[0].headerRow === 3 && eq(srcs[0].cols, ['MRN', 'Exam Date', 'Modality', 'Report']), 'header found below a title row (spreadsheet row 3)');
  ok(eq(srcs[0].rows.map((x) => x.excelRow), [4, 6]) && srcs[0].blankRows === 1, 'spreadsheet row numbers kept across a blank row');
  const g = srcs.map((s) => ING.guessMapping(s.cols, s.rows));
  ok(eq(g[0], { mrn: 'MRN', date: 'Exam Date', report: 'Report', modality: 'Modality' }) && eq(g[2], { mrn: 'Patient ID', date: 'Date of Study', report: 'Narrative', modality: '' }), 'columns guessed from different names in the two files');
  ok(!(g[1].mrn && g[1].report), 'a notes sheet has no MRN or report column guessed (the page starts it unticked)');
  const mappings = { [srcs[0].sourceId]: g[0], [srcs[2].sourceId]: g[2] }; const include = { [srcs[0].sourceId]: true, [srcs[1].sourceId]: false, [srcs[2].sourceId]: true };
  let res = ING.buildReports(srcs, { mappings, include, today: TODAY });
  ok(!res.ok && res.asks.length === 1 && res.asks[0].sourceId === srcs[2].sourceId && res.asks[0].example === '05/02/2023', 'only file B\'s date column is asked about');
  res = ING.buildReports(srcs, { mappings, include, dateAnswers: { [res.asks[0].key]: 'dmy' }, today: TODAY });
  ok(res.ok && res.reports.length === 4, 'four reports from two files after the answer');
  const R = res.reports;
  ok(R[0].text === '  SYNTHETIC text kept as typed\n  with two lines  ', 'report text from the .xlsx kept exactly (spaces and line break)');
  ok(R[0].date === '2020-04-12' && R[0].fileName === 'SYN-A.xlsx' && R[0].sheet === 'Reports' && R[0].excelRow === 4 && R[0].fileSha256 === fA.sha256, 'Excel date cell read; file, sheet, row and file SHA-256 kept');
  ok(R[2].date === '2023-02-05' && R[2].dateOrder === 'dmy' && R[2].dateHow === 'your answer for this column', 'answer applied and named on the report');
  ok(R[1].mrn === '007' && R[3].mrn === '7', '"007" (text) and "7" stay apart');
  const c = COH.build(R); ok(c.patients.find((p) => p.mrn === 'SYN1').nExams === 2, 'SYN1 joined across the two files');
  const again = ING.buildReports([...ING.sourcesFromBook(read(bufA), fA), ...ING.sourcesFromBook(read(bufB), fB)], { mappings, include, dateAnswers: { [srcs[2].sourceId + '|Date of Study']: 'dmy' }, today: TODAY });
  ok(eq(again.reports.map((x) => x.reportId), R.map((x) => x.reportId)), 'report IDs are the same when the same files are read again');
  const renamed = ING.sourcesFromBook(read(bufA), Object.assign({}, fA, { name: 'copy.xlsx', sha256: 'f'.repeat(64) }));
  ok(renamed[0].contentHash === srcs[0].contentHash && renamed[0].sourceId !== srcs[0].sourceId, 'same sheet content in another file: same content fingerprint, different source');
}

console.log('--- Mixed date formats ---');
{
  const r = run([HDR,
    ['SYN1', '2020-04-12', T(1)], ['SYN1', 'Apr 13, 2020', T(2)], ['SYN1', '14-Apr-2020', T(3)], ['SYN1', 43936, T(4)], ['SYN1', '2020-04-16 13:45', T(5)],
    ['SYN1', '25/04/2020', T(6)], ['SYN1', '26/04/2020', T(7)], ['SYN1', '03/05/2020', T(8)], ['SYN1', '30/13/2020', T(9)], ['SYN1', '04/05/20', T(10)], ['SYN1', '2031-01-01', T(11)], ['SYN1', '1965-01-01', T(12)], ['SYN1', 'unknown', T(13)], ['SYN1', '', T(14)], ['SYN1', '31/02/2020', T(15)]]);
  const R = r.reports, d = (i) => R[i].date;
  ok(r.res.ok && r.res.plans[r.srcs[0].sourceId].order === 'dmy' && /found from the values/.test(r.res.plans[r.srcs[0].sourceId].how), 'a column with 25/04/2020 is read day first without asking');
  ok(d(0) === '2020-04-12' && d(1) === '2020-04-13' && d(2) === '2020-04-14', 'ISO, "Apr 13, 2020" and "14-Apr-2020" read');
  ok(d(3) === '2020-04-15' && R[3].warnings.includes('date_serial'), 'plain number read as an Excel day number, flagged');
  ok(d(4) === '2020-04-16' && R[4].time === '13:45', 'date with time keeps the time');
  ok(d(7) === '2020-05-03', '03/05/2020 read day first in this column');
  ok(R[8].dateState === 'unreadable' && R[8].warnings.includes('date_unreadable'), '30/13/2020 unreadable');
  ok(d(9) === '2020-05-04' && R[9].warnings.includes('date_two_digit_year'), 'two-digit year read and flagged');
  ok(R[10].warnings.includes('date_future') && R[11].warnings.includes('date_early'), 'future and pre-1970 dates flagged, not changed');
  ok(R[12].dateState === 'unreadable' && R[13].dateState === 'missing' && R[13].warnings.includes('date_missing'), 'words unreadable, blank missing');
  ok(R[14].dateState === 'unreadable', '31/02/2020 (no such day) unreadable');
  const p = r.pat('SYN1');
  ok(p.timeline.slice(-4).every((e) => e.undated && !e.counted) && p.nUndated === 4, 'undated reports listed last, not counted, not placed in order');
  ok(r.quality.dates.missing === 1 && r.quality.dates.unreadable === 3, 'data-quality date counts');
}
{
  const aoa = [HDR, ['SYN1', '03/04/2020', T(1)], ['SYN1', '05/06/2020', T(2)]];
  const r = run(aoa);
  ok(!r.res.ok && r.res.asks[0].asDmy === '2020-04-03' && r.res.asks[0].asMdy === '2020-03-04', 'only ambiguous dates: stops and asks with both readings');
  const k = r.res.asks[0].key;
  ok(run(aoa, { dateAnswers: { [k]: 'mdy' } }).reports[0].date === '2020-03-04' && run(aoa, { dateAnswers: { [k]: 'dmy' } }).reports[0].date === '2020-04-03', 'the answer decides the order for the whole column');
  ok(run(aoa, { dateOrder: 'dmy' }).res.ok, 'TAL\'s explicit date setting (day first) is used without asking');
  const mixed = run([HDR, ['SYN1', '25/04/2020', T(1)], ['SYN1', '04/25/2020', T(2)]]);
  ok(!mixed.res.ok && mixed.res.asks[0].mixed, 'a column with both 25/04 and 04/25 stops and asks');
  const fixed = run([HDR, ['SYN1', '25/04/2020', T(1)], ['SYN1', '04/25/2020', T(2)]], { dateAnswers: { [mixed.res.asks[0].key]: 'dmy' } });
  ok(fixed.reports[1].dateState === 'unreadable' && fixed.reports[1].warnings.includes('date_misfit'), 'after the answer, a date that cannot fit is unreadable and flagged');
  const same = run([HDR, ['SYN1', '05/05/2020', T(1)]]);
  ok(same.res.ok && same.reports[0].date === '2020-05-05', '05/05/2020 reads the same either way, so no question');
}

console.log('--- Report text kept unchanged ---');
{
  const texts = ['  leading and trailing spaces  ', 'line one\r\nline two\n\nline four', 'Ünïcødé — “quotes” ≤ 5 mm', '<b>not html</b> & ampersand', 'x'.repeat(32767)];
  const r = run([HDR, ...texts.map((t, i) => [`SYN${i}`, '2020-01-01', t]), ['SYN9', '2020-01-01', ''], ['SYN8', '2020-01-01', 12345]]);
  ok(texts.every((t, i) => r.reports[i].text === t), 'every text equals the cell exactly');
  ok(texts.every((t, i) => r.reports[i].textSha256 === crypto.createHash('sha256').update(t, 'utf8').digest('hex')), 'text SHA-256 matches an independent SHA-256');
  ok(r.reports[4].warnings.includes('text_excel_limit'), 'text of exactly 32,767 characters flagged as possibly cut off');
  ok(r.reports[5].textState === 'missing' && r.reports[5].warnings.includes('text_missing') && r.pat('SYN9').nExams === 0 && r.pat('SYN9').nReports === 1, 'blank text: kept, flagged, not counted as an exam');
  ok(r.reports[6].text === '12345' && r.reports[6].warnings.includes('text_short'), 'a number in the report column becomes its text and is flagged short');
}

console.log('--- Modality ---');
{
  const H = ['MRN', 'Exam Date', 'Modality', 'Report'];
  const r = run([H,
    ['SYN1', '2020-01-01', 'CTA HEAD/NECK', T(1)], ['SYN1', '2020-01-02', 'CT Angiography Head', T(2)], ['SYN1', '2020-01-03', 'MR Angio', T(3)], ['SYN1', '2020-01-04', 'Cerebral angiogram', T(4)],
    ['SYN1', '2020-01-05', 'CT Head WO', T(5)], ['SYN1', '2020-01-06', 'CTA / MRA', T(6)],
    ['SYN1', '2020-01-07', '', 'SYNTHETIC. CT angiography of the head was performed.'], ['SYN1', '2020-01-08', '', 'SYNTHETIC. MRA head. Compared with prior CTA.'], ['SYN1', '2020-01-09', '', 'SYNTHETIC. MRI brain without contrast.'],
    ['SYN1', '2020-01-10', '', 'SYNTHETIC. Diagnostic cerebral angiography with digital subtraction.'], ['SYN1', '2020-01-11', '', 'SYNTHETIC. Time-of-flight images of the circle of Willis.']]);
  const m = r.reports.map((x) => `${x.modality}/${x.modalitySource}`);
  ok(eq(m.slice(0, 6), ['CTA/column', 'CTA/column', 'MRA/column', 'DSA/column', 'Other/column', 'Unknown/column']), 'column values: CTA, "CT Angiography" is CTA not DSA, MRA, DSA, Other, two names Unknown');
  ok(r.reports[4].modalityRaw === 'CT Head WO' && r.reports[4].warnings.includes('modality_other'), 'Other keeps the value as typed');
  // Phase 7 fix A6: a modality named only as the prior exam ("Compared with prior CTA") no longer sets or conflicts with
  // this exam's modality, so row 8 is MRA. Two modalities named for this exam still give Unknown (checked just below).
  ok(m[6] === 'CTA/inferred' && m[7] === 'MRA/inferred' && m[8] === 'Unknown/none', 'text: one modality inferred; a prior CTA does not count against MRA; MRI without MRA -> Unknown');
  ok(r.reports[8].warnings.includes('modality_unknown'), 'Unknown carries its reason');
  { const two = ING.modalityFromText('SYNTHETIC. MRA head and CTA neck.'); ok(two.modality === 'Unknown' && two.flags.includes('modality_conflict_text'), 'text: two modalities named for this exam -> Unknown with a conflict reason'); }
  const ev = r.reports[6].modalityEvidence; ok(ev && r.reports[6].text.slice(ev.start, ev.end) === ev.text && ev.text === 'CT angiography', 'inferred modality links to the exact words in the report');
  ok(m[9] === 'DSA/inferred' && m[10] === 'MRA/inferred', 'DSA and time-of-flight MRA inferred from text');
}

console.log('--- Mapping checks ---');
{
  const cols = ['MRN', 'Exam Date', 'Report'];
  ok(SCH.checkMapping(cols, { mrn: 'MRN', date: 'Exam Date', report: 'Report' }).length === 0, 'complete mapping passes');
  ok(SCH.checkMapping(cols, { mrn: 'MRN', date: '', report: 'Report' }).some((x) => /Exam date/.test(x)), 'missing exam date column is named');
  ok(SCH.checkMapping(cols, { mrn: 'MRN', date: 'MRN', report: 'Report' }).some((x) => /both/.test(x)), 'one column chosen twice is refused');
  ok(SCH.checkMapping(cols, { mrn: 'MRN', date: 'Exam Date', report: 'Gone' }).some((x) => /not in this sheet/.test(x)), 'a column that is not in the sheet is refused');
  const srcs = ING.sourcesFromBook(book1([HDR, ['SYN1', '2020-01-01', T(1)]]), fileOf('x.xlsx', 'x'));
  const res = ING.buildReports(srcs, { mappings: { [srcs[0].sourceId]: { mrn: 'MRN', date: '', report: 'Report' } }, include: { [srcs[0].sourceId]: true } });
  ok(!res.ok && res.problems.length === 1 && !res.reports, 'build stops on an invalid mapping and makes no reports');
  ok(!ING.buildReports(srcs, { mappings: {}, include: { [srcs[0].sourceId]: false } }).ok, 'build stops when no sheet is used');
}

console.log('--- Data-quality report holds no MRN or report text ---');
{
  const r = run([HDR, ['SYNSECRET1', '2020-01-01', 'SYNTHETIC unique phrase zebra-quartz'], ['', '2020-01-02', 'SYNTHETIC unique phrase walrus-opal'], ['SYNSECRET2', 'bad', 'SYNTHETIC unique phrase heron-jade']]);
  const dump = JSON.stringify(VAL.qualityTables(r.quality, r.res.plans)) + JSON.stringify(Object.assign({}, r.quality));
  ok(!/SYNSECRET|zebra|walrus|heron/.test(dump), 'summary and saved sheets contain no MRN and no report text');
  ok(r.quality.issues.some((x) => x.excelRow === 3) && r.quality.exclusions.every((x) => x.reason && x.excelRow), 'they give spreadsheet rows and a reason for every exclusion');
  ok(VAL.qualityTables(r.quality, r.res.plans).map((s) => s.name).join(',') === 'Summary,Modality,Date order,Not counted,Rows to check,Warning types,Sheets', 'saved report sheets');
}

console.log('--- Audit fixes (Dec 17 2026): text file encoding (ALA-01) ---');
{
  const readText = (bytes) => TalRead.readBuffer(XLSX, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { mode: 'iso', isText: true });
  const csv = 'MRN,Exam Date,Report\nSYN1,2020-01-01,SYNTHETIC Café “aneurysm” 3 mm – invented\n';
  const u8 = readText(Buffer.from(csv, 'utf8'));
  ok(u8.encoding === 'utf-8' && u8.sheets[u8.order[0]].rows[1][2] === 'SYNTHETIC Café “aneurysm” 3 mm – invented', 'UTF-8 CSV without a byte-order mark keeps accents, curly quotes and dashes exactly');
  const bom = readText(Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(csv, 'utf8')]));
  ok(bom.encoding === 'utf-8-bom' && bom.sheets[bom.order[0]].rows[0][0] === 'MRN' && bom.sheets[bom.order[0]].rows[1][2].includes('Café “aneurysm”'), 'UTF-8 CSV with a byte-order mark: mark removed, text kept');
  const cp = readText(Buffer.from([...Buffer.from('MRN,Exam Date,Report\nSYN1,2020-01-01,SYNTHETIC '), 0x93, 0x43, 0x61, 0x66, 0xE9, 0x94, 0x0A]));
  ok(cp.encoding === 'windows-1252' && cp.sheets[cp.order[0]].rows[1][2] === 'SYNTHETIC “Café”', 'a Windows-1252 CSV (Excel on Windows) is read as Windows-1252, quotes and accents right');
  const semi = readText(Buffer.from('MRN;Exam Date;Report\n007;2020-01-01;SYNTHETIC é\n', 'utf8'));
  ok(eq(semi.sheets[semi.order[0]].rows, [['MRN', 'Exam Date', 'Report'], ['007', '2020-01-01', 'SYNTHETIC é']]), 'semicolon-separated text still splits into columns, leading zeros kept');
  const tsv = readText(Buffer.from('MRN\tExam Date\tReport\n007\t2020-01-01\tSYNTHETIC "x", y\n', 'utf8'));
  ok(eq(tsv.sheets[tsv.order[0]].rows[1], ['007', '2020-01-01', 'SYNTHETIC "x", y']), 'tab-separated text still splits into columns');
  const xl = (() => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['a', 'b'], ['é', 1]]), 'S'); const b = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }); return TalRead.readBuffer(XLSX, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { mode: 'iso' }); })();
  ok(xl.encoding === undefined && xl.sheets.S.rows[1][0] === 'é', 'Excel workbooks are read as before, with no encoding note');
  const srcs = ING.sourcesFromBook(cp, fileOf('SYN.csv', 'cp'));
  ok(srcs[0].encoding === 'windows-1252', 'the sheet records the encoding it was read in');
  const s8 = ING.sourcesFromBook(u8, fileOf('SYN.csv', csv)); const m8 = { [s8[0].sourceId]: ING.guessMapping(s8[0].cols, s8[0].rows) };
  const rep = ING.buildReports(s8, { mappings: m8, include: { [s8[0].sourceId]: true }, today: TODAY }).reports[0];
  ok(rep.text === 'SYNTHETIC Café “aneurysm” 3 mm – invented' && rep.textSha256 === globalThis.SGS.util.sha256('SYNTHETIC Café “aneurysm” 3 mm – invented'), 'the report text, and its fingerprint, come from the correctly read text');
  const q = VAL.summary(s8, { [s8[0].sourceId]: true }, [], null, null);
  ok(q.sources.list[0].encoding === 'utf-8' && VAL.qualityTables(q, null).find((x) => x.name === 'Sheets').table.cols.includes('Text encoding'), 'data-quality report names each sheet\'s text encoding');
}

console.log('--- Audit fixes: MRN changed by the ".0" rule is flagged (ALA-02) ---');
{
  const r = run([HDR, ['12345.0', '2020-01-01', T(1)], ['12345', '2020-02-01', T(2)], [' SYN8 ', '2020-01-01', T(3)], [12345, '2020-03-01', T(4)], ['SYN7.0', '2020-01-01', T(5)]]);
  ok(r.reports[0].mrn === '12345' && r.reports[0].warnings.includes('mrn_trailing_zero') && SCH.level('mrn_trailing_zero') === 'warn', '"12345.0" is still matched as 12345, and the row is flagged for review');
  ok(r.pat('12345').nReports === 3 && r.quality.issues.some((x) => x.excelRow === 2 && x.codes.includes('mrn_trailing_zero')), 'the flag is listed under reports to check');
  ok(!r.reports[1].warnings.includes('mrn_trailing_zero') && !r.reports[2].warnings.includes('mrn_trailing_zero') && !r.reports[3].warnings.includes('mrn_trailing_zero') && !r.reports[4].warnings.includes('mrn_trailing_zero'), 'no flag for an MRN typed without ".0", for trimmed spaces, for a number cell, or for "SYN7.0" (kept as typed)');
}

console.log('--- Audit fixes: duplicate with a different modality is flagged (ALA-03) ---');
{
  const H = ['MRN', 'Exam Date', 'Modality', 'Report'];
  const r = run([H, ['SYN1', '2020-05-01', 'CTA', T(1)], ['SYN1', '2020-05-01', 'MRA', T(1)], ['SYN2', '2020-05-01', 'CTA', T(2)], ['SYN2', '2020-05-01', 'CT angiogram', T(2)], ['SYN3', '2020-05-01', 'US', T(3)], ['SYN3', '2020-05-01', 'Plain film', T(3)]]);
  const R = r.reports;
  ok(R[1].duplicateOf === R[0].reportId && R[0].warnings.includes('dup_modality_conflict') && R[1].warnings.includes('dup_modality_conflict'), 'same text, same day, CTA vs MRA: still one exam, both rows flagged');
  ok(!R[3].warnings.includes('dup_modality_conflict') && R[3].duplicateOf === R[2].reportId, '"CTA" and "CT angiogram" (both CTA) are not a conflict');
  ok(R[4].warnings.includes('dup_modality_conflict') && R[5].warnings.includes('dup_modality_conflict'), 'two different "Other" values are a conflict');
  ok(r.quality.duplicates.modalityConflicts === 2 && r.quality.issues.some((x) => x.codes.includes('dup_modality_conflict')), 'data-quality report counts them and lists the rows');
}

console.log('--- Audit fixes: sheet with no header row (ALA-04) ---');
{
  const aoa = [['SYN1', '2020-01-01', T(1)], ['SYN1', '2021-01-01', T(2)], ['SYN2', '2021-06-01', T(3)]];
  const s = ING.sourcesFromBook(book1(aoa), fileOf('SYN-noheader.xlsx', 'nh'))[0];
  ok(s.headerless === true && s.headerRow === null && eq(s.cols, ['Column 1', 'Column 2', 'Column 3']), 'a first row of data is not taken as column names');
  ok(s.rows.length === 3 && s.rows[0].excelRow === 1 && s.rows[0].cells[2] === T(1), 'the first row is kept as a report, with its own spreadsheet row number');
  const r = run(aoa, { map: { mrn: 'Column 1', date: 'Column 2', report: 'Column 3' } });
  ok(r.reports.length === 3 && r.pat('SYN1').nExams === 2, 'every row becomes a report once the columns are chosen');
  const num = ING.sourcesFromBook(book1([[1001, '03/04/2020', 'SYNTHETIC short'], [1002, '05/06/2021', 'SYNTHETIC short 2']]), fileOf('n.xlsx', 'n'))[0];
  ok(num.headerless && num.rows.length === 2, 'a sheet of numbers and dates with no text-heavy row is also read as having no header');
  const withHdr = ING.sourcesFromBook(book1([HDR, ...aoa]), fileOf('h.xlsx', 'h'))[0];
  ok(!withHdr.headerless && withHdr.headerRow === 1 && withHdr.rows.length === 3, 'a sheet with a header row is read as before');
  const titled = ING.sourcesFromBook(book1([['SYNTHETIC export, made up'], [], ['MRN', 'Exam Date', 'Report'], ...aoa]), fileOf('t.xlsx', 't'))[0];
  ok(!titled.headerless && titled.headerRow === 3 && titled.rows.length === 3, 'a title row above the header still finds the header');
  const odd = ING.sourcesFromBook(book1([['MRN', 'Exam Date 2', 'Report'], ...aoa]), fileOf('o.xlsx', 'o'))[0];
  ok(!odd.headerless, 'a header name that contains a number is still a header');
  const q = VAL.summary([s], { [s.sourceId]: true }, [], null, null);
  ok(VAL.qualityTables(q, null).find((x) => x.name === 'Sheets').table.rows[0][3] === 'none (first row read as data)', 'data-quality report says the sheet had no header row');
  for (const { file, book } of require('../fixtures/ala/sample.js').books()) for (const x of ING.sourcesFromBook(book, file)) ok(!x.headerless, `made-up example sheet "${x.label}" still has its header row`);
}

console.log('--- Audit fixes: two files with the same name and size, no fingerprint (ALA-05) ---');
{
  const f = { name: 'SYN.xlsx', size: 999, sha256: null };
  const a = ING.sourcesFromBook(book1([HDR, ['SYN1', '2020-01-01', T(1)]]), f)[0];
  const b = ING.sourcesFromBook(book1([HDR, ['SYN2', '2020-01-01', T(2)]]), f)[0];
  const c = ING.sourcesFromBook(book1([HDR, ['SYN1', '2020-01-01', T(1)]]), f)[0];
  ok(a.sourceId !== b.sourceId, 'different content gives different sheet IDs, so neither is dropped');
  ok(a.sourceId === c.sourceId, 'the same content gives the same sheet ID (a true repeat)');
  const withSha = ING.sourcesFromBook(book1([HDR, ['SYN1', '2020-01-01', T(1)]]), fileOf('SYN.xlsx', 'abc'))[0];
  const old = 'S' + require('crypto').createHash('sha256').update(fileOf('SYN.xlsx', 'abc').sha256 + '|Sheet1').digest('hex').slice(0, 10);
  ok(withSha.sourceId === old, 'with a file fingerprint, sheet IDs (and so report IDs) are unchanged from before');
}

console.log('--- Audit fixes: same-day exams with no times (ALA-06) ---');
{
  const r = run([HDR, ['SYN1', '2020-01-01', T(1)], ['SYN1', '2020-03-01', T(2)], ['SYN1', '2020-03-01', T(3)], ['SYN1', '2020-04-01', T(4)]]);
  const tl = r.pat('SYN1').timeline;
  ok(eq(tl.map((e) => e.examLabel), ['1', '2a', '2b', '3']) && eq(tl.map((e) => e.examNo), [1, 2, 2, 3]), 'two exams on one day with no times share number 2 (2a, 2b); the next exam is 3');
  ok(eq(tl.map((e) => e.daysFromPrevious), [null, 60, 60, 31]) && eq(tl.map((e) => e.daysFromFirst), [0, 60, 60, 91]), 'neither same-day exam gets a 0-day interval; both are measured from the previous exam day');
  ok(tl[1].orderUnknown && tl[2].orderUnknown && !tl[0].orderUnknown && tl[1].sameDay && /order not known/.test(tl[1].note), 'they are marked same day, order not known');
  const p = r.pat('SYN1'); ok(p.nExams === 4 && p.nExamDays === 3 && p.spanDays === 91, 'four counted exams on three exam days; span unchanged');
  const t = run([HDR, ['SYN1', '2020-01-01', T(1)], ['SYN1', '2020-03-01 14:30', T(2)], ['SYN1', '2020-03-01 09:15', T(3)]]).pat('SYN1').timeline;
  ok(eq(t.map((e) => e.examLabel), ['1', '2', '3']) && eq(t.map((e) => e.time), ['', '09:15', '14:30']) && eq(t.map((e) => e.daysFromPrevious), [null, 60, 0]) && !t[1].orderUnknown, 'with distinct times, same-day exams are numbered in time order (0 days between is then real)');
  const m = run([HDR, ['SYN1', '2020-03-01 09:15', T(2)], ['SYN1', '2020-03-01', T(3)]]).pat('SYN1').timeline;
  ok(eq(m.map((e) => e.examLabel), ['1a', '1b']) && m.every((e) => e.orderUnknown), 'one timed and one untimed report on the same day: order not known');
  const d = run([HDR, ['SYN1', '2020-03-01', T(2)], ['SYN1', '2020-03-01', T(2)], ['SYN1', '2020-05-01', T(3)]]).pat('SYN1').timeline;
  ok(eq(d.map((e) => e.examLabel), ['1', '', '2']), 'an exact duplicate on the same day does not split the exam number');
}

console.log('--- Independence and storage (static checks of the ALA files) ---');
{
  const dir = __dirname; const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.startsWith('t_'));
  const src = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/[^:'"`]\/\/ .*$/gm, ''); // code only, comments removed
  ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src), 'ALA never uses browser storage');
  ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|navigator\.sendBeacon/.test(src), 'ALA makes no network calls');
  ok(!/mineText|\bFINDINGS\b|['"]textmine['"]|tools-b|Accio|accio/.test(src), 'ALA uses nothing from the Report text miner or Accio');
  ok(!/console\.(log|info|warn|error)/.test(src), 'ALA logs nothing to the console');
  ok(!/\.innerHTML\s*=\s*[^`]*\br\.text\b/.test(src) && /markEvidence/.test(src), 'report text reaches the page only through escaping');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
