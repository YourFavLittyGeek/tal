// Last encounter finder (Dec 19 2026): made-up data only. Includes checks for audit fixes LE-1 to LE-15.
const RT = require('./core.js'); require('./tools-a.js'); require('./tools-b.js'); require('./fixtures/sample2.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const run = (main, P, other) => RT.runTool(RT.byId.lastenc, { main, other }, { today: '2026-12-19', ...P });
const T = (rows) => RT.table(['MRN', 'Encounter Date'], rows);
const SH = 'Last encounter, short (YYYYMMDD)', ISO = 'Last encounter date (YYYY-MM-DD)', CNT = 'Encounters counted', DAYS = 'Encounter days', NOTE = 'Note';
const get = (o, m, c) => { const r = o.table.rows.find((x) => x[0] === m); const j = o.table.cols.indexOf(c); return r && j >= 0 ? r[j] : undefined; };
const sum = (o, k) => (o.extras.find((e) => e.name === 'Summary').table.rows.find((r) => r[0] === k) || [])[1];
const removed = (o) => o.extras.find((e) => e.name === 'Removed rows').table.rows;
const notes = (o) => o.report.filter((b) => b.type === 'note').map((b) => b.text).join('\n');
// 1. date styles to short dates (LE-10 styles at the end)
const styles = ['03/14/2025 10:42:00 AM', '2025-03-14T10:42', '2025-03-14T10:42:00', '14-Mar-2025 10:42', 'March 14, 2025 10:42 AM', 'Friday, March 14, 2025', 45730, 45730.75, '45730', '20250314', 20250314, '20250314 1042', '3/14/25', '2025/03/14 22:10', 'Mar 14 2025',
  '20250314104200', '202503141042', 'Mar-14-2025', '2025-Mar-14', '14/Mar/2025', 'Mar-14-2025 10:42 AM', '2025-03-14T12:00:00Z'];
const locDay = (iso) => { const x = new Date(iso); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
styles.forEach((v, k) => { const want = /Z$/.test(String(v)) ? locDay(v) : '2025-03-14'; const o = run(T([['A' + k, v]]), {}); ok(get(o, 'A' + k, SH) === want.replace(/-/g, '') && get(o, 'A' + k, ISO) === want, `style ${JSON.stringify(v)} -> ${get(o, 'A' + k, SH)} (want ${want})`); }); // LH-4: a Z time is checked against this computer's day
// 2. YYYYDDMM and no ISO column
{ const o = run(T([['1', '2025-03-04 08:00']]), { fmt: 'ydm', iso: false }); ok(get(o, '1', 'Last encounter, short (YYYYDDMM)') === '20250403', 'ydm format'); ok(o.table.cols.indexOf(ISO) < 0, 'iso column off'); ok(/cannot read YYYYDDMM/.test(notes(o)) && /load this YYYYDDMM file again/.test(notes(o)), 'notes when ISO off and when YYYYDDMM'); }
// 3. month first / day first / Data page (LE-5)
{ const a = run(T([['1', '03/04/2025']]), { order: 'mdy' }), b = run(T([['1', '03/04/2025']]), { order: 'dmy' }), c = run(T([['1', '03/04/2025']]), {}); ok(get(a, '1', ISO) === '2025-03-04', 'mdy'); ok(get(b, '1', ISO) === '2025-04-03', 'dmy'); ok(get(c, '1', ISO) === '2025-03-04' && /the default, since the Data page/.test(sum(c, 'Dates like 03/04/2025 read')), 'default month first when Data page works it out');
  RT.dateOrder = 'dmy'; const d = run(T([['1', '03/04/2025']]), {}); ok(get(d, '1', ISO) === '2025-04-03' && /Data page setting/.test(sum(d, 'Dates like 03/04/2025 read')), 'LE-5 follows the Data page day first');
  const e = run(T([['1', '03/04/2025']]), { order: 'mdy' }); ok(get(e, '1', ISO) === '2025-03-04', 'tool setting still wins when chosen'); RT.dateOrder = 'auto'; }
// 4. auto order: found from the values, or asks
{ const o = run(T([['1', '25/03/2024'], ['1', '03/04/2025']]), { order: 'auto' }); ok(get(o, '1', ISO) === '2025-04-03', 'auto finds day first from 25/03');
  let asked = null; try { run(T([['1', '03/04/2025'], ['1', '05/06/2024']]), { order: 'auto' }); } catch (e) { asked = e.dateAsk; } ok(asked && asked[0].name === 'Encounter Date', 'auto asks when it cannot tell');
  RT.dateAnswers['Encounter Date'] = 'dmy'; const o2 = run(T([['1', '03/04/2025'], ['1', '05/06/2024']]), { order: 'auto' }); ok(get(o2, '1', ISO) === '2025-04-03', 'auto uses the saved answer'); delete RT.dateAnswers['Encounter Date']; }
// 5. blanks first, placeholders, future, unreadable, today counts
{ const o = run(T([['', ''], ['1', ''], ['1', '12/31/9999'], ['1', '9999-12-31 00:00:00'], ['1', 2958465], ['1', 99991231], ['1', '2026-12-20'], ['1', '01/02/2031 9:00 AM'], ['1', '2026-12-19 23:59'], ['1', '2025-06-01'], ['1', 'pending'], ['1', '14/03/2025'], ['', '2024-01-01']]), {});
  ok(sum(o, 'Blank dates (removed first)') === 2, 'blank dates counted, blank MRN + blank date counted as blank'); ok(sum(o, 'Year 9999 (placeholder dates)') === 4, 'four year-9999 styles'); ok(sum(o, 'After today (future encounters)') === 2, 'two future');
  ok(sum(o, 'Unreadable dates') === 2, 'two unreadable'); ok(sum(o, 'Blank patient ID') === 1, 'blank MRN');
  ok(get(o, '1', SH) === '20261219' && get(o, '1', CNT) === 2, 'today itself counts; 2 encounters used'); ok(removed(o).length === 11, 'removed rows listed: ' + removed(o).length);
  ok(removed(o).some((x) => x[4] === 'Year 9999 (placeholder date)' && x[3] === '99991231'), 'year 9999 row shows its short date');
  ok(/looks? day first/.test(notes(o)), 'day-first hint'); }
// 6. latest kept, times dropped, encounter days, leading zeros
{ const o = run(T([['00123', '2024-01-05 08:00'], ['00123', '2024-01-05 17:00'], ['00123', '2023-01-01'], ['123', '2022-02-02']]), {});
  ok(get(o, '00123', SH) === '20240105' && get(o, '00123', CNT) === 3 && get(o, '00123', DAYS) === 2, 'latest, count 3, 2 days'); ok(get(o, '123', SH) === '20220202', 'leading zeros kept apart'); }
// 7. patient with only removed dates; LE-12 wording
{ const o = run(T([['9', '12/31/9999'], ['9', '2030-01-01'], ['9', '2031-01-01']]), {}); const nt = get(o, '9', NOTE);
  ok(get(o, '9', SH) === '' && nt === 'No valid encounter date: 1 year 9999 date, 2 future dates', 'LE-12 note: ' + nt);
  ok(o.extras.some((e) => e.name === 'Patients with no last encounter' && e.table.rows.length === 1), 'no-date sheet'); }
// 8. anchor mode
{ const enc = T([['1', '2024-01-01'], ['1', '2024-03-01 10:00'], ['1', '2024-05-01'], ['2', '2024-03-01'], ['3', '2024-01-01'], ['3', '2024-02-01'], ['4', '2030-01-01']]);
  const anc = RT.table(['MRN', 'MRI Date'], [['1', '2024-03-01'], ['1', '2024-04-15'], ['2', '2024-03-01'], ['2', '2024-03-01'], ['4', '2024-01-01'], ['5', '2024-01-01']]);
  const a = run(enc, { mode: 'anchor' }, anc), b = run(enc, { mode: 'anchor', aday: 'not' }, anc), D = 'Days from last encounter to anchor';
  ok(get(a, '1', ISO) === '2024-03-01' && get(a, '1', D) === 0, 'anchor day counts; earliest anchor used');
  ok(get(b, '1', ISO) === '2024-01-01' && get(b, '1', D) === 60, 'anchor day does not count');
  ok(get(b, '2', ISO) === '' && /before the anchor date/.test(get(b, '2', NOTE)), 'only anchor-day encounter, excluded');
  ok(get(a, '3', NOTE) === 'No usable anchor date: 2 encounters not counted', 'LE-12 no anchor note: ' + get(a, '3', NOTE)); ok(/No valid encounter on or before/.test(get(a, '4', NOTE)), 'future only');
  ok(get(a, '5', NOTE) === 'No encounter rows', 'anchor-only patient');
  ok(sum(a, 'Patients with several anchor dates (earliest used)') === 1, 'LE-13 same anchor day twice is not several'); ok(sum(a, 'After the anchor date') === 1, 'after anchor counted');
  ok(a.table.cols[1] === 'Anchor date (YYYY-MM-DD)' && a.table.cols[2] === ISO && get(a, '1', 'Anchor, short (YYYYMMDD)') === '20240301', 'LE-2 ISO columns first, anchor short date'); }
// 9. errors
{ let m = ''; try { run(T([['1', '2024-01-01']]), { mode: 'anchor' }); } catch (e) { m = e.message; } ok(/anchor date table/.test(m), 'anchor mode needs the table');
  m = ''; try { run(T([['1', '2024-01-01']]), { today: 'soon' }); } catch (e) { m = e.message; } ok(/not a date/.test(m), 'bad today');
  m = ''; try { run(T([['1', '2024-01-01']]), { mrn: 'Encounter Date' }); } catch (e) { m = e.message; } ok(/same column/.test(m), 'same column'); }
// 10. computer date used when empty
{ const o = RT.runTool(RT.byId.lastenc, { main: T([['1', '2024-01-01']]) }, {}); const n = new Date(); ok(sum(o, "Today's date used") === RT.iso(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())), 'computer date'); }
// 11. pipeline: output feeds the next step, and the date column later tools guess is readable (LE-2)
{ const ws = RT.sampleWorkspace(); ws.start = 'Encounters';
  const steps = [{ id: 's1', tool: 'lastenc', params: { today: '2026-12-19' }, inputs: { main: '@prev' } }, { id: 's2', tool: 'statsexport', params: {}, inputs: { main: '@prev' } }];
  const res = RT.runPipeline(ws, steps); ok(res.every((r) => !r.error), 'pipeline runs: ' + res.map((r) => r.error || 'ok').join(' | '));
  const t = res[0].table, j = t.cols.indexOf(ISO); ok(t.rows.filter((r) => r[j]).every((r) => RT.date(r[j]) != null), 'ISO column readable by TAL'); ok(res[1].rowsIn === t.rows.length, 'next step got the rows');
  ok(RT.guessCol(t.cols, /^last|last.?(follow|contact|visit|seen)|censor|follow.?up.?date/i) === ISO && RT.guessCol(t.cols, /end|last|censor|exit/i) === ISO, 'LE-2 later tools guess the YYYY-MM-DD column');
  const res2 = RT.runPipeline(ws, [{ id: 'a', tool: 'lastenc', params: { today: '2026-12-19', mode: 'anchor' }, inputs: { main: 'Encounters', other: 'MRI dates' } }]); ok(!res2[0].error && res2[0].table.rows.length > 0, 'anchor mode as a pipeline step'); }
// 12. sample table
{ const ws = RT.sampleWorkspace(); const o = run(ws.tables.Encounters, {}); ok(sum(o, 'Year 9999 (placeholder dates)') >= 6 && sum(o, 'After today (future encounters)') >= 3 && sum(o, 'Blank dates (removed first)') >= 3 && sum(o, 'Unreadable dates') >= 2, 'sample has every kind');
  ok(o.extras.find((e) => e.name === 'Cleaned encounters').table.rows.length === ws.tables.Encounters.rows.length, 'cleaned sheet has every row'); }
// LE-1: one patient with 300,000 rows
{ const rows = []; for (let i = 0; i < 300000; i++) rows.push(['X', `2024-01-${String(1 + (i % 28)).padStart(2, '0')}`]); rows.push(['X', '2024-02-02']); let o = null, err = '';
  try { o = run(T(rows), {}); } catch (e) { err = e.message; } ok(o && get(o, 'X', ISO) === '2024-02-02' && get(o, 'X', CNT) === 300001 && get(o, 'X', DAYS) === 29, 'LE-1 300k rows for one patient: ' + err); }
// LE-3: placeholder years
{ const o = run(T([['1', '0001-01-01'], ['2', '0001-01-01 00:00:00'], ['3', '0025-03-14'], ['4', '1899-12-30'], ['5', '1900-01-01'], ['6', '00010101'], ['7', '3/14/25'], ['8', '0001-01-01'], ['8', '2020-05-05']]), {});
  ok(sum(o, 'Year before 1900 (placeholder dates)') === 6, 'LE-3 six pre-1900 placeholders: ' + sum(o, 'Year before 1900 (placeholder dates)'));
  ok(get(o, '1', ISO) === '' && /date before 1900/.test(get(o, '1', NOTE)), 'LE-3 0001-01-01 is not 2001'); ok(get(o, '5', ISO) === '1900-01-01', 'LE-3 1900-01-01 kept as a real date'); ok(get(o, '7', ISO) === '2025-03-14', 'two-digit year still 2025'); ok(get(o, '8', ISO) === '2020-05-05', 'real date beats a placeholder');
  ok(removed(o).some((x) => x[3] === '00010101'), 'LE-3 short date of year 1 padded'); }
// LE-4: time zones turned into the computer's local day
{ const loc = (iso) => { const x = new Date(iso); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  for (const v of ['2025-03-15T02:30:00Z', '2025-03-15T02:30:00.000+00:00', '2025-03-14T23:30:00-05:00', '2025-03-15T08:00:00+0530']) { const o = run(T([['1', v]]), {}); ok(get(o, '1', ISO) === loc(v) && sum(o, "Dates with a time zone (changed to this computer's local day)") === 1, `LE-4 ${v} -> ${get(o, '1', ISO)} (local ${loc(v)})`); }
  const o = run(T([['1', '2025-03-15T02:30:00Z']]), {}); ok(/had a time zone/.test(notes(o)), 'LE-4 note'); }
// LE-6, LE-7: column guesses
{ const g = (cols, k, of) => RT.resolve(RT.byId.lastenc, {}, { main: RT.table(cols, []), other: of ? RT.table(of, []) : null })[k];
  ok(g(['MRN', 'Visit Type', 'Contact Date'], 'edate') === 'Contact Date', 'LE-6 Visit Type not taken for the date'); ok(g(['MRN', 'Birth Date', 'Visit Date'], 'edate') === 'Visit Date', 'birth date skipped');
  ok(g(['MRN', 'Encounter Date'], 'adate', ['MRN', 'Birth Date', 'Surgery Date']) === 'Surgery Date', 'LE-7 anchor skips Birth Date'); ok(g(['MRN', 'Encounter Date'], 'adate', ['MRN', 'Date of Death', 'Stroke Date']) === 'Stroke Date', 'LE-7 anchor skips death date'); }
// LE-8: anchor table chosen, mode left on today
{ const o = run(T([['1', '2025-06-01']]), {}, RT.table(['MRN', 'Date'], [['1', '2024-02-01']])); ok(/anchor table was not used/.test(notes(o)), 'LE-8 note'); }
// LE-9: anchors after today
{ const o = run(T([['1', '2025-06-01'], ['2', '2025-06-01']]), { mode: 'anchor' }, RT.table(['MRN', 'Date'], [['1', '2027-06-01'], ['2', '12/31/2099']])); ok(sum(o, 'Anchor dates after today (used)') === 2 && /after today; they were used/.test(notes(o)), 'LE-9 future anchors counted'); }
// LE-10: numbers and digit text read the same
{ const o = run(T([['1', 5000], ['2', '5000'], ['3', 1001], ['4', '2024']]), {}); ok(sum(o, 'Unreadable dates') === 4, 'LE-10 small numbers and a bare year are unreadable as number and as text'); }
// LE-11: column name and note
{ const o = run(T([['1', '2025-01-01']]), {}); ok(o.extras[0].table.cols[0] === 'Row in table' && /Row in table counts the header/.test(notes(o)), 'LE-11 row column explained'); }
// LE-14: YYYYDDMM read back in
{ const a = run(T([['1', '2025-03-04']]), { fmt: 'ydm' }); const short = get(a, '1', 'Last encounter, short (YYYYDDMM)'); const b = run(T([['1', short]]), { in8: 'ydm' }); ok(short === '20250403' && get(b, '1', ISO) === '2025-03-04', 'LE-14 YYYYDDMM read back with the input choice'); }
// LE-15: "Date as written" stays text when saved
{ const o = run(T([['', '2024-05-02 10:00'], ['1', '2024-05-02 10:00']]), {}); const t = o.extras.find((e) => e.name === 'Removed rows').table, s = RT.toSheet('x', t); ok(s.conv(t.rows[0][2], 2) === '2024-05-02 10:00' && typeof s.conv('2024-05-02', 0) === 'object', 'LE-15 as-written column stays text, others still become dates'); }
// LF-1: every tool's date guess on this output picks the readable YYYY-MM-DD column (today mode and anchor mode)
{ const ws = RT.sampleWorkspace(); const outs = [run(ws.tables.Encounters, {}), run(ws.tables.Encounters, { mode: 'anchor' }, ws.tables['MRI dates'])];
  const want = [['index', 'date'], ['exposure', 'anchor'], ['pdc', 'date'], ['comorb', 'date'], ['lastenc', 'edate'], ['tte', 'last'], ['tvsplit', 'end']];
  outs.forEach((o, k) => { for (const [tid, key] of want) { const p = RT.byId[tid].params.find((x) => x.key === key); if (!p || !p.guess) continue; const g = RT.guessCol(o.table.cols, p.guess, p.not); ok(!g || RT.date(o.table.rows.find((r) => r[o.table.cols.indexOf(g)])?.[o.table.cols.indexOf(g)]) != null, `LF-1 ${k ? 'anchor' : 'today'} mode: ${tid}.${key} guesses a readable column (${g})`); } }); }
// LF-2: placeholders with a time zone keep their reason in every time zone; 1900-01-01 stays real
{ const o = run(T([['1', '9999-12-31T23:59:59Z'], ['2', '1900-01-01T00:00:00Z'], ['3', '0001-01-01T00:00:00Z'], ['4', '9999-12-31T23:59:59-10:00']]), {});
  ok(sum(o, 'Year 9999 (placeholder dates)') === 2 && sum(o, 'Year before 1900 (placeholder dates)') === 1 && get(o, '2', ISO) === '1900-01-01' && sum(o, 'After today (future encounters)') === 0 && sum(o, 'Unreadable dates') === 0, 'LF-2 placeholders with Z are not shifted (TZ ' + process.env.TZ + ')'); }
// LF-3: digit text
{ const o = run(T([['1', '021524'], ['2', '123124'], ['3', '250314'], ['4', '1234567'], ['5', '45730'], ['6', '2958465'], ['7', 45730], ['8', '045730']]), {});
  ok(sum(o, 'Unreadable dates') === 5 && get(o, '5', ISO) === '2025-03-14' && get(o, '7', ISO) === '2025-03-14' && sum(o, 'Year 9999 (placeholder dates)') === 1, 'LF-3 6-7 digit text unreadable; 5-digit text and numbers still Excel dates');
  ok(/written as 6 digits/.test(notes(o)), 'LF-3 note for 6-digit dates'); }
// LF-4: saved per-column answer used in the default mode
{ RT.dateAnswers['Encounter Date'] = 'dmy'; const o = run(T([['1', '03/04/2025']]), {}); ok(get(o, '1', ISO) === '2025-04-03' && /saved answer/.test(sum(o, 'Dates like 03/04/2025 read')), 'LF-4 saved answer used'); delete RT.dateAnswers['Encounter Date']; }
// LF-5: years before 1900 stay text in .xlsx
{ const s = RT.toSheet('x', RT.table(['d'], [['0001-01-01'], ['1900-01-01']])); ok(s.conv('0001-01-01', 0) === '0001-01-01' && s.conv('1900-02-28', 0) === '1900-02-28' && typeof s.conv('1900-03-01', 0) === 'object' && typeof s.conv('1901-01-01', 0) === 'object', 'LF-5/LG-2 dates before 1900-03-01 stay text, later ones become dates'); }
// LF-6: zones in other styles
{ const loc = (iso) => { const x = new Date(iso); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  for (const [v, iso] of [['03/15/2025 02:30 UTC', '2025-03-15T02:30:00Z'], ['Sat, 15 Mar 2025 02:30:00 GMT', '2025-03-15T02:30:00Z'], ['2025-03-15T02:30:00+05', '2025-03-15T02:30:00+05:00'], ['Fri Mar 14 2025 22:30:00 GMT-0400 (Eastern Daylight Time)', '2025-03-15T02:30:00Z'], ['03/15/2025 2:30 AM Z', '2025-03-15T02:30:00Z']]) { const o = run(T([['1', v]]), {}); ok(get(o, '1', ISO) === loc(iso) && sum(o, "Dates with a time zone (changed to this computer's local day)") === 1, `LF-6 ${v} -> ${get(o, '1', ISO)} (local ${loc(iso)})`); } }
// LF-7: offsets over 14 hours
{ const o = run(T([['1', '2025-03-15T02:30:00+25:00'], ['2', '2025-03-15T02:30:00+14:30'], ['3', '2025-03-15T02:30:00+05:75']]), {}); ok(sum(o, 'Unreadable dates') === 0 && sum(o, 'Dates with an offset that is not a real time zone (read as written)') === 3 && ['1', '2', '3'].every((m) => get(o, m, ISO) === '2025-03-15') && /not a real time zone \(over 14 hours/.test(notes(o)), 'LF-7/LG-1 offsets over 14 hours are not zones: read as written and counted'); }
// LF-8: zone named; YYYYDDMM hint
{ const o = run(T([['1', '2025-03-15T02:30:00Z']]), {}); ok(sum(o, "This computer's time zone") && /\(.+\) before the day was taken/.test(notes(o)), 'LF-8 zone named');
  const b = run(T([['1', '20230315'], ['2', '20230106']]), { in8: 'ydm' }); ok(/would be valid as YYYYMMDD/.test(notes(b)), 'LF-8 hint when YYYYDDMM does not fit'); }
// LF-9: wording
{ const o = run(T([['1', '2025-06-01']]), { mode: 'anchor' }, RT.table(['MRN', 'Date'], [['1', '2027-06-01']])); ok(/Check it if/.test(notes(o)), 'LF-9 singular');
  const b = run(T([['1', '2025-06-01']]), { in8: 'ydm' }); ok(/like 20251403 are read as YYYYDDMM/.test(notes(b)), 'LF-9 YYYYDDMM example'); }
// ---------- third audit (LG-1 to LG-6) ----------
// LG-1: time ranges are not time zones; real offsets still work
{ for (const v of ['2025-03-14 14:00-15:00', '2025-03-14 23:00-23:30', '03/14/2025 9:00-10:00', '2025-03-14 09:00-10:00', '2025-03-14 10:42-1', '03/14/2025 09:00 - 10:00', '9:00 AM-9:30 AM 03/14/2025']) { const o = run(T([['1', v]]), {}); if (v.startsWith('9:00 AM')) { ok(sum(o, 'Unreadable dates') === 1, 'LH-4 "9:00 AM-9:30 AM 03/14/2025" is unreadable (as in other TAL tools)'); continue; } ok(get(o, '1', ISO) === '2025-03-14' && sum(o, "Dates with a time zone (changed to this computer's local day)") === 0 && sum(o, 'Unreadable dates') === 0, `LG-1 time range ${v} -> ${get(o, '1', ISO)}`); }
  const loc = (iso) => { const x = new Date(iso); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  for (const [v, iso] of [['2025-03-15T02:30-05:00', '2025-03-15T07:30:00Z'], ['2025-03-15 02:30:00-0500', '2025-03-15T07:30:00Z'], ['2025-03-15 02:30 -05:00', '2025-03-15T07:30:00Z'], ['03/15/2025 02:30 GMT-0500', '2025-03-15T07:30:00Z']]) { const o = run(T([['1', v]]), {}); ok(get(o, '1', ISO) === loc(iso), `LG-1 real offset ${v} -> ${get(o, '1', ISO)} (local ${loc(iso)})`); } }
// LG-2: early 1900 dates stay text in .xlsx (tool output and other tools)
{ const o = run(T([['1', '1900-01-01'], ['2', '1900-02-28'], ['3', '1900-03-01']]), {}); const s = RT.toSheet('x', o.table), j = o.table.cols.indexOf(ISO);
  ok(o.table.rows.map((r) => typeof s.conv(r[j], j)).join() === 'string,string,object', 'LG-2 1900-01-01 and 1900-02-28 saved as text, 1900-03-01 as a date'); }
// LG-3: anchor order named
{ RT.dateAnswers['Surgery Date'] = 'dmy'; const o = run(T([['1', '2025-01-01']]), { mode: 'anchor' }, RT.table(['MRN', 'Surgery Date'], [['1', '03/04/2025']])); delete RT.dateAnswers['Surgery Date'];
  ok(get(o, '1', 'Anchor date (YYYY-MM-DD)') === '2025-04-03' && /day first \(your saved answer/.test(sum(o, 'Anchor dates like 03/04/2025 read')), 'LG-3 anchor order in the Summary: ' + sum(o, 'Anchor dates like 03/04/2025 read')); }
// LG-4: wording, and which table the values are in
{ const a = run(T([['1', '031425']]), {}); ok(/1 encounter date is written as 6 digits .* Write it with/.test(notes(a)), 'LG-4 singular 6-digit note');
  const b = run(T([['1', '031425'], ['2', '040124']]), {}); ok(/2 encounter dates are written as 6 digits .* Write them with/.test(notes(b)), 'LG-4 plural 6-digit note');
  const c = run(T([['1', '2025-01-01']]), { mode: 'anchor' }, RT.table(['MRN', 'Date'], [['1', '031425'], ['1', '2025-03-01T10:00:00Z']])); ok(/1 anchor date is written as 6 digits/.test(notes(c)) && /1 anchor date had a time zone/.test(notes(c)) && sum(c, "Encounter dates with a time zone (changed to this computer's local day)") === 0 && sum(c, 'Anchor dates with a time zone (changed the same way)') === 1, 'LG-4 anchor values named as anchor');
  const d = run(T([['1', '20230315'], ['2', '20230106']]), { in8: 'ydm' }); ok(/1 encounter date written as 8 digits could not be read as YYYYDDMM/.test(notes(d)), 'LG-4 8-digit note wording'); }
// LG-5: compact HL7 date-times with a zone; comma fractions
{ const loc = (iso) => { const x = new Date(iso); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  for (const [v, iso] of [['20250314233000-0500', '2025-03-15T04:30:00Z'], ['20250314233000+0000', '2025-03-14T23:30:00Z'], ['20250314T233000Z', '2025-03-14T23:30:00Z'], ['20250314T2330Z', '2025-03-14T23:30:00Z'], ['2025-03-14T23:30:00,5Z', '2025-03-14T23:30:00Z']]) { const o = run(T([['1', v]]), {}); ok(get(o, '1', ISO) === loc(iso) && sum(o, "Dates with a time zone (changed to this computer's local day)") === 1, `LG-5 ${v} -> ${get(o, '1', ISO)} (local ${loc(iso)})`); }
  const e = run(T([['1', '2025-03-14T23:30:00 EST']]), {}); ok(get(e, '1', ISO) === '2025-03-14', 'LG-5 EST read as written'); }
// LG-6: exposure start/stop guesses skip "Days ..." columns
{ const ws = RT.sampleWorkspace(); const o = run(ws.tables.Encounters, { mode: 'anchor' }, ws.tables['MRI dates']); const tv = RT.byId.tvsplit.params; for (const k of ['xs', 'xe']) { const p = tv.find((x) => x.key === k); ok(!/^days/i.test(RT.guessCol(o.table.cols, p.guess, p.not)), `LG-6 tvsplit.${k} does not take a Days column`); } }
// ---------- regression table: every value the three audits raised, with the expected result in every time zone ----------
// kind: ISO date kept, or the removed reason. Values whose day depends on the zone are in the LE-4/LF-6/LG-1/LG-5 checks above.
{ const R = [['03/14/2025 10:42:00 AM', '2025-03-14'], ['12:30 AM 03/14/2025', '2025-03-14'], ['03/14/2025 12:30 AM', '2025-03-14'], ['03/14/2025 12:30 PM', '2025-03-14'], ['03/14/2025 11:59 p.m.', '2025-03-14'], ['03/14/2025 1:05PM', '2025-03-14'],
    ['14 March 2025', '2025-03-14'], ['Mar. 14, 2025', '2025-03-14'], ['3/14/49', 'future'], ['3/14/50', '1950-03-14'], ['2024-02-29', '2024-02-29'], ['2025-02-29', 'unread'], ['02/30/2025', 'unread'], ['13/13/2025', 'unread'], ['00/10/2025', 'unread'],
    [45730.9999999, '2025-03-14'], [1000, 'unread'], [5000, 'unread'], ['5000', 'unread'], [1001, 'unread'], ['2024', 'unread'], [2958465, 'y9999'], [2958466, 'unread'], ['2958465', 'y9999'], ['2958465.5', 'y9999'], ['20000', '1954-10-03'], ['045730', 'unread'], ['45730.5', '2025-03-14'],
    ['12/31/9999', 'y9999'], ['9999-12-31 23:59:59', 'y9999'], ['31-Dec-9999', 'y9999'], ['Dec 31, 9999', 'y9999'], [99991231, 'y9999'], ['99991231', 'y9999'], ['1/1/9999', 'y9999'], ['9999-12-31T23:59:59Z', 'y9999'], ['9999-12-31T23:59:59-10:00', 'y9999'],
    ['0001-01-01', 'pre1900'], ['0001-01-01 00:00:00', 'pre1900'], ['0025-03-14', 'pre1900'], ['1899-12-30', 'pre1900'], ['00010101', 'pre1900'], ['0001-01-01T00:00:00Z', 'pre1900'], ['1900-01-01', '1900-01-01'], ['1900-01-01T00:00:00Z', '1900-01-01'], ['1900-01-01T02:00+05:00', '1900-01-01'], ['1900-12-31T23:00Z', '1900-12-31'],
    ['99999999', 'unread'], ['19999', 'unread'], ['031425.0', 'unread'], ['2958466', 'unread'], ['2025-03-14T10:00:00GMT+14:01', '2025-03-14'], ['2025-03-14 10:42' + ' '.repeat(20000) + 'x', '2025-03-14'], ['0000-00-00', 'unread'], ['123124', 'unread'], ['250314', 'unread'], ['202503', 'unread'], ['1234567', 'unread'], ['021524', 'unread'], ['031425', 'unread'], ['040124', 'unread'], ['99999', 'future'],
    ['20250314104200', '2025-03-14'], ['202503141042', '2025-03-14'], ['Mar-14-2025', '2025-03-14'], ['2025-Mar-14', '2025-03-14'], ['14/Mar/2025', '2025-03-14'], ['2025-Feb-30', 'unread'], ['202513141042', 'unread'], ['20250314T104200', '2025-03-14'],
    ['2026-12-19 23:59', '2026-12-19'], ['2026-12-20', 'future'], ['2026-12-20 00:00', 'future'], ['', 'blank'], ['   ', 'blank'], [null, 'blank'], ['pending', 'unread'], ['see note', 'unread']];
  const KEY = { future: 'After today (future encounter)', unread: 'Unreadable date', y9999: 'Year 9999 (placeholder date)', pre1900: 'Year before 1900 (placeholder date)', blank: 'Blank date' };
  const rows = R.filter((x) => x[1] !== null).map((x, i) => ['R' + i, x[0]]); const o = run(T(rows), {}); const rm = removed(o); let bad = [];
  R.filter((x) => x[1] !== null).forEach(([v, want], i) => { const m = 'R' + i; let got; const r = rm.find((x) => x[1] === m); got = r ? Object.keys(KEY).find((k) => KEY[k] === r[4]) || r[4] : get(o, m, ISO); if (got !== want) bad.push(`${JSON.stringify(v).slice(0, 60)}: got ${got}, want ${want}`); });
  ok(!bad.length, `regression table (${rows.length} values, TZ ${process.env.TZ || 'local'}): ${bad.join('; ')}`);
  const sm = o.extras.find((e) => e.name === 'Summary').table.rows; const used = sum(o, 'Encounter rows used'); const parts = ['Blank dates (removed first)', 'Blank patient ID', 'Unreadable dates', 'Year 9999 (placeholder dates)', 'Year before 1900 (placeholder dates)', 'After today (future encounters)'].reduce((a, k) => a + sum(o, k), 0);
  ok(parts + used === sum(o, 'Rows read') && sm.length > 5, 'regression table: rows read = used + every reason'); }
// ---------- fourth audit (LH-1 to LH-5) and a zone table: value, UTC instant it stands for (null = read as written), counter ----------
{ const Z = [['2025-03-14 23:30-05:00', null, 'ambZone'], ['2025-03-14 14:00-15:00', null, 'ambZone'], ['03/14/2025 9:00-10:00', null, 'ambZone'], ['2025-03-14 10:42-1', null, 'ambZone'],
    ['2025-03-14 23:30+05:30', '2025-03-14T18:00:00Z', 'tz'], ['2026-12-20 01:00+05:30', '2026-12-19T19:30:00Z', 'tz'], ['03/14/2025 11:30PM-05:00', null, 'ambZone'], ['Mar 14, 2025 23:30-0500', '2025-03-15T04:30:00Z', 'tz'],
    ['20250314T23:30-05:00', '2025-03-15T04:30:00Z', 'tz'], ['20250314 233000-0500', '2025-03-15T04:30:00Z', 'tz'], ['20250314233000-05', '2025-03-15T04:30:00Z', 'tz'], ['2025031423-0500', '2025-03-15T04:00:00Z', 'tz'],
    ['2025-03-14 23:30:00-05:00', '2025-03-15T04:30:00Z', 'tz'], ['2025-03-14 23:30 -05:00', '2025-03-15T04:30:00Z', 'tz'], ['2025-03-14T23:30-05:00', '2025-03-15T04:30:00Z', 'tz'], ['2025-03-14 23:30-0500', '2025-03-15T04:30:00Z', 'tz'],
    ['2025-03-14T10:00:00+05:75', null, 'badZone'], ['2025-03-15T02:30:00+25:00', null, 'badZone'], ['2025-03-14 10:42 PST', null, ''], ['2025-03-14 23:30+05', '2025-03-14T18:30:00Z', 'tz'], ['20250314 013000-0500', '2025-03-14T06:30:00Z', 'tz'], ['2025-03-14 20:00-0800', '2025-03-15T04:00:00Z', 'tz4'], ['20250314 2300-0100', '2025-03-15T00:00:00Z', 'tz4'], ['20250314 2330-0500', '2025-03-15T04:30:00Z', 'tz4'], ['20250314 1200-1200', '2025-03-15T00:00:00Z', 'tz4'], ['2025-03-14 22:00+2', null, 'ambZone']];
  const bad = [];
  for (const [v, at, kind] of Z) { const info = {}; const ms = RT.leParse(v, 'mdy', { info }); const want = at ? locDay(at) : v.slice(0, 10).replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$1-$2').replace(/^Mar 14, 2/, '2025-03-14').slice(0, 10); const got = ms == null ? null : RT.iso(ms);
    if (got !== want || (kind && !info[kind]) || (!kind && Object.keys(info).length)) bad.push(`${v}: got ${got} ${JSON.stringify(info)}, want ${want} ${kind}`); }
  ok(!bad.length, `LH-1/LH-3 zone table (${Z.length} values, TZ ${process.env.TZ || 'local'}): ${bad.join('; ')}`);
  const o = run(T([['1', '2025-03-14 14:00-15:00'], ['2', '2025-03-14 09:00-10:00']]), {}); ok(sum(o, 'Dates with a time then -hh:mm or +h, a range or a zone (read as written)') === 2 && /2 encounter dates have a time followed by a dash/.test(notes(o)), 'LH-1 ambiguous rows counted and named');
  const b = run(T([['1', '2025-01-01']]), { mode: 'anchor' }, RT.table(['MRN', 'Date'], [['1', '2025-03-14T10:00:00+25:00']])); ok(sum(b, 'Encounter dates with an offset that is not a real time zone (read as written)') === 0 && sum(b, 'Anchor dates with an offset that is not a real time zone (read as written)') === 1 && /minutes over 59/.test(notes(b)), 'LH-2 over-14 split by table and reworded');
  const c = run(T([['1', '20250314233000-0500']]), { in8: 'ydm' }); ok(/written as 8 digits could not be read as YYYYDDMM/.test(notes(c)), 'LH-3 HL7 value counted in the YYYYDDMM hint');
  const t0 = Date.now(); run(T([['1', '2025-03-14 10:42' + ' '.repeat(50000) + 'x']]), {}); ok(Date.now() - t0 < 200, 'LH-5 a cell with 50,000 spaces is fast'); }
// ---------- fifth audit (LI-1 to LI-3) ----------
{ // LI-1: these could be time ranges: day as written, counted as ambiguous, never shifted
  const A = ['03/14/2025 9:00AM-10:00', '03/14/2025 9:00 AM-10:00', '2025-03-14 9:00a.m.-10:00', '03/14/2025 11:00PM-11:30', '2025-03-14 09:00-1000', '2025-03-14 22:00+2', '20250314 0900-1000', '20250314 09-10', '20250314 1200-1300', '20250314 12-13'];
  const bad = []; for (const v of A) { const info = {}; const ms = RT.leParse(v, 'mdy', { info }); if (RT.iso(ms) !== '2025-03-14' || info.ambZone !== 1 || info.tz) bad.push(`${v}: ${RT.iso(ms)} ${JSON.stringify(info)}`); }
  ok(!bad.length, `LI-1 time ranges read as written (${A.length} values, TZ ${process.env.TZ || 'local'}): ${bad.join('; ')}`);
  // still zones: "+hh:mm", "+hhmm", a 4-digit "-hhmm" that can't be a later time, true HL7 with no space
  const Zs = [['2025-03-14 23:30+05:30', '2025-03-14T18:00:00Z'], ['2025-03-14 23:30+0530', '2025-03-14T18:00:00Z'], ['2025-03-14 23:30-0500', '2025-03-15T04:30:00Z'], ['20250314090000-1000', '2025-03-14T19:00:00Z'], ['20250314 2330-0500', '2025-03-15T04:30:00Z'], ['03/14/2025 11:30 PM -05:00', '2025-03-15T04:30:00Z'], ['03/14/2025 11:30:00PM-05:00', '2025-03-15T04:30:00Z']];
  const bad2 = []; for (const [v, at] of Zs) { const info = {}; const ms = RT.leParse(v, 'mdy', { info }); if (RT.iso(ms) !== locDay(at) || info.tz !== 1) bad2.push(`${v}: ${RT.iso(ms)} ${JSON.stringify(info)} want ${locDay(at)}`); }
  ok(!bad2.length, `LI-1 real zones still converted: ${bad2.join('; ')}`); }
{ // LI-2: only rows whose date reads are counted as ambiguous; the note says they were then checked
  const o = run(T([['1', '2025-03-14 09:00-10:00'], ['2', '2025-02-30 10:00-11:00'], ['3', '9999-12-31 10:00-11:00'], ['4', '2026-12-25 10:00-11:00']]), {});
  ok(sum(o, 'Dates with a time then -hh:mm or +h, a range or a zone (read as written)') === 3 && sum(o, 'Unreadable dates') === 1 && /then checked them like any other date/.test(notes(o)), 'LI-2 unreadable row not counted; note says the rest were checked'); }
{ // LI-3: same label for both tables; explained once; YYYYDDMM hint on the zone path
  const o = run(T([['1', '2025-03-14 09:00-10:00'], ['1', '2025-03-13 09:00-10:00']]), { mode: 'anchor' }, RT.table(['MRN', 'Date'], [['1', '2025-03-20 08:00-09:00']]));
  ok(sum(o, 'Anchor dates with a time then -hh:mm or +h, a range or a zone (read as written)') === 1 && sum(o, 'Encounter dates with a time then -hh:mm or +h, a range or a zone (read as written)') === 2, 'LI-3 same label for both tables');
  const nt = notes(o); ok(/2 encounter dates and 1 anchor date have a time followed by a dash/.test(nt) && (nt.match(/could be a time range or a time zone/g) || []).length === 1, 'LI-3 explained once');
  const b = run(T([['1', '20250314T23:30-05:00']]), { in8: 'ydm' }); ok(/written as 8 digits could not be read as YYYYDDMM/.test(notes(b)), 'LI-3 YYYYDDMM hint for 20250314T23:30-05:00'); }
// ---------- sixth audit (LJ-1 to LJ-3) ----------
{ const locDay2 = (iso) => locDay(iso);
  // LJ-1: two-digit +hh straight after a time is a zone; one-digit +h stays open
  const a = {}; const ma = RT.leParse('2025-03-14 23:30+05', 'mdy', { info: a }); ok(RT.iso(ma) === locDay2('2025-03-14T18:30:00Z') && a.tz === 1 && !a.ambZone, `LJ-1 "+05" after a time is a zone: ${RT.iso(ma)} ${JSON.stringify(a)}`);
  const a2 = {}; const mb = RT.leParse('2025-03-14 23:30+15', 'mdy', { info: a2 }); ok(RT.iso(mb) === '2025-03-14' && a2.ambZone === 1, 'LJ-1 "+15" (not an offset) stays open');
  const a3 = {}; const mc = RT.leParse('2025-03-14 22:00+2', 'mdy', { info: a3 }); ok(RT.iso(mc) === '2025-03-14' && a3.ambZone === 1, 'LJ-1 one-digit "+2" stays open');
  const o = run(T([['1', '2025-03-14 22:00+2']]), {}); ok(/a dash or plus sign/.test(notes(o)) && sum(o, 'Dates with a time then -hh:mm or +h, a range or a zone (read as written)') === 1, 'LJ-1 note and label mention plus');
  // LJ-2: HL7 with a space and seconds is a zone
  const b = {}; const mbb = RT.leParse('20250314 013000-0500', 'mdy', { info: b }); ok(RT.iso(mbb) === locDay2('2025-03-14T06:30:00Z') && b.tz === 1 && !b.ambZone, `LJ-2 "20250314 013000-0500" converted: ${RT.iso(mbb)}`);
  const b2 = {}; const mb2 = RT.leParse('20250314 0130-0500', 'mdy', { info: b2 }); ok(RT.iso(mb2) === '2025-03-14' && b2.ambZone === 1, 'LJ-2 "20250314 0130-0500" (no seconds, later time) stays open');
  // LJ-3: 4-digit offset straight after a time is converted, counted and named
  const c = run(T([['1', '2025-03-14 20:00-0800'], ['2', '2025-03-14 23:30-0500'], ['3', '2025-03-14 23:30:00-0500']]), {});
  ok(sum(c, 'Dates read as a time zone from a 4-digit offset straight after a time (like 23:30-0500; also in the time zone row)') === 2 && /overnight time ranges/.test(notes(c)) && /check the rows marked "time zone from a 4-digit offset" in the Status column of Cleaned encounters/.test(notes(c)), 'LJ-3 4-digit offsets counted and named (seconds form not counted)');
  const d = run(T([['1', '2025-01-01']]), { mode: 'anchor' }, RT.table(['MRN', 'Date'], [['1', '2025-03-14 20:00-0800']])); ok(sum(d, 'Anchor dates read as a time zone from a 4-digit offset straight after a time (also in the time zone row)') === 1 && /1 anchor date had a time followed straight away by a 4-digit offset/.test(notes(d)) && /check this anchor date in your anchor table/.test(notes(d)) && !/Cleaned encounters/.test(notes(d).split('\n').find((x) => /4-digit offset/.test(x))), 'LJ-3 anchor table counted separately'); }
// ---------- seventh audit (LK-1, LK-2) ----------
{ // LK-1: HL7 with a space and an overnight-style 4-digit offset is counted on the 4-digit row and named, like the ISO form
  for (const v of ['20250314 2300-0100', '20250314 1200-1200', '20250314 2000-0800']) { const i = {}; RT.leParse(v, 'mdy', { info: i }); ok(i.tz === 1 && i.tz4 === 1 && !i.ambZone, `LK-1 "${v}" counted as tz4: ${JSON.stringify(i)}`); }
  for (const v of ['20250314 1200-1300', '20250314 233000-0500', '20250314233000-0500', '20250314T2300-0100', '20250314 2300-01:00', '20250314 2300+0100']) { const i = {}; RT.leParse(v, 'mdy', { info: i }); ok(!i.tz4, `LK-1 "${v}" not on the 4-digit row: ${JSON.stringify(i)}`); }
  const o = run(T([['1', '20250314 2300-0100'], ['2', '2025-03-14 23:30-0500']]), {}); ok(sum(o, 'Dates read as a time zone from a 4-digit offset straight after a time (like 23:30-0500; also in the time zone row)') === 2 && sum(o, 'Dates with a time zone (changed to this computer\'s local day)') === 2 && /overnight time ranges/.test(notes(o)), 'LK-1 HL7 and ISO forms both on the 4-digit row');
  // LK-2: rows read through a 4-digit offset are marked in Cleaned encounters, kept or removed; other rows are not
  const ce = (x) => x.extras.find((e) => e.name === 'Cleaned encounters').table.rows;
  const p = run(T([['1', '2025-03-14 20:00-0800'], ['1', '2025-03-10'], ['2', '2025-03-14 23:30:00-0500'], ['3', '2026-12-25 20:00-0800'], ['4', '20250314 2300-0100']]), {});
  const st = ce(p).map((r) => r[4]);
  ok(st[0] === 'Kept (time zone from a 4-digit offset: check)' && st[1] === 'Kept' && st[2] === 'Kept' && /^Removed|future|after today/i.test(st[3]) && / \(time zone from a 4-digit offset: check\)$/.test(st[3]) && st[4] === 'Kept (time zone from a 4-digit offset: check)', `LK-2 Status marks: ${JSON.stringify(st)}`);
  ok(!p.extras.find((e) => e.name === 'Removed rows').table.rows.some((r) => /4-digit/.test(r[4])), 'LK-2 Removed rows keep their plain reason');
  const q = run(T([['1', '2025-03-14 20:00-0800']]), { mode: 'anchor' }, RT.table(['MRN', 'Date'], [['1', '2025-03-20 20:00-0800']])); const nq = notes(q).split('\n').find((x) => /4-digit offset/.test(x)) || '';
  ok(/1 encounter date .* 1 anchor date/.test(nq) && /Status column of Cleaned encounters and this anchor date in your anchor table/.test(nq), `LK-2 both tables pointed to the right place: ${nq}`); }
console.log(`t_lastenc: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
