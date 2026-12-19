/* ALA cohort: reports grouped by patient (MRN, exactly as TAL's MRN rule gives it) and put in date order.
   A patient's timeline lists every report: dated ones by exam date (then time, then load order),
   undated ones after them in load order. Exam numbers count exam days of dated reports with text that are not exact
   duplicates; same-day reports with no distinct times share a number with letters (2a, 2b), since their order is not known.
   Reports with no usable MRN are not given to any patient; they are returned in `unassigned` with their reason.
   Phase 1 only: nothing here reads the report text for findings. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const DAY = 86400000;
  const cmpMrn = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // plain text order: "007" and "7" stay apart

  function build(reports) {
    const groups = new Map(); const unassigned = [];
    for (const r of reports) {
      if (r.mrnState !== 'ok') { unassigned.push({ reportId: r.reportId, reason: r.mrnState === 'missing' ? 'MRN missing' : 'MRN unreadable', source: r.sourceLabel, excelRow: r.excelRow }); continue; }
      (groups.get(r.mrn) || groups.set(r.mrn, []).get(r.mrn)).push(r);
    }
    const patients = [];
    for (const [mrn, list] of groups) {
      const dated = list.filter((r) => r.dateState === 'ok').sort((a, b) => a.dateMs - b.dateMs || a.loadOrder - b.loadOrder);
      const undated = list.filter((r) => r.dateState !== 'ok').sort((a, b) => a.loadOrder - b.loadOrder);
      const timeline = [];
      for (const r of dated) {
        const counts = r.textState === 'ok' && !r.duplicateOf;
        timeline.push({ reportId: r.reportId, date: r.date, time: r.time, modality: r.modality, modalitySource: r.modalitySource, examNo: null, examLabel: '', daysFromFirst: null, daysFromPrevious: null, counted: counts,
          note: r.duplicateOf ? 'exact duplicate, not counted' : r.textState !== 'ok' ? 'no report text, not counted' : '', sameDay: false, orderUnknown: false, _day: Math.floor(r.dateMs / DAY) * DAY });
      }
      // Exam numbers count exam days. Counted reports on one day are numbered in time order only when each has its own
      // time; otherwise their order is not known, so they share one number with letters (2a, 2b), and none of them is
      // given a 0-day interval from the other: each is measured from the previous exam day.
      const days = []; for (const e of timeline) if (e.counted) { const g = days.length && days[days.length - 1][0]._day === e._day ? days[days.length - 1] : null; if (g) g.push(e); else days.push([e]); }
      let n = 0, firstMs = null, prevMs = null;
      for (const g of days) {
        const day = g[0]._day; if (firstMs == null) firstMs = day;
        const fromFirst = Math.round((day - firstMs) / DAY), fromPrev = prevMs == null ? null : Math.round((day - prevMs) / DAY);
        const timed = g.every((e) => e.time) && new Set(g.map((e) => e.time)).size === g.length;
        if (g.length === 1 || timed) {
          g.forEach((e, i) => { n++; e.examNo = n; e.examLabel = String(n); e.daysFromFirst = fromFirst; e.daysFromPrevious = i ? 0 : fromPrev; });
        } else {
          n++;
          g.forEach((e, i) => { e.examNo = n; e.examLabel = n + String.fromCharCode(97 + Math.min(i, 25)); e.orderUnknown = true; e.daysFromFirst = fromFirst; e.daysFromPrevious = fromPrev;
            e.note = 'same day as another exam, order not known (no distinct times)'; });
        }
        if (g.length > 1) for (const e of g) e.sameDay = true;
        prevMs = day;
      }
      for (const e of timeline) delete e._day;
      for (const r of undated) timeline.push({ reportId: r.reportId, date: '', time: '', modality: r.modality, modalitySource: r.modalitySource, examNo: null, examLabel: '', daysFromFirst: null, daysFromPrevious: null, counted: false,
        note: r.dateState === 'missing' ? 'date missing, not placed in order' : 'date unreadable, not placed in order', sameDay: false, orderUnknown: false, undated: true });
      const counted = timeline.filter((e) => e.counted);
      const mods = {}; for (const e of counted) mods[e.modality] = (mods[e.modality] || 0) + 1;
      const warn = list.reduce((a, r) => a + r.warnings.filter((w) => ALA.schema.level(w) !== 'info').length, 0);
      patients.push({
        mrn, nReports: list.length, nExams: counted.length, nExamDays: new Set(counted.map((e) => e.date)).size, nUndated: undated.length, nExactDuplicates: list.filter((r) => r.dupKind === 'exact').length,
        firstDate: counted.length ? counted[0].date : '', lastDate: counted.length ? counted[counted.length - 1].date : '',
        spanDays: counted.length ? counted[counted.length - 1].daysFromFirst : null, modalities: mods, sameDayExams: timeline.some((e) => e.sameDay),
        nWarnings: warn, timeline,
      });
    }
    patients.sort((a, b) => cmpMrn(a.mrn, b.mrn));
    return { patients, unassigned, byId: new Map(reports.map((r) => [r.reportId, r])) };
  }

  const api = { build };
  ALA.cohort = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
