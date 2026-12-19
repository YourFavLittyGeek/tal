/* ALA Phase 6: study IDs for pseudonymized research exports (decision D8, spec section 14). No DOM.
   - Each patient gets a random study ID ("ALA-" and 8 characters). It is never made from the MRN: not a hash, not a
     sort order, not a count (Phase 0 requirement 6), so the study ID alone cannot be turned back into the MRN.
   - The only link back to the MRN is the crosswalk, a separate file the user saves and keeps apart from the export.
     A crosswalk saved earlier can be loaded again so the same patient keeps the same study ID in later exports.
   - Pseudonymized is not de-identified: dates, places in the text and rare findings can still point to a person.
     Every pseudonymized export carries the label "Pseudonymized — not de-identified".
   - scrub() takes the patient's own MRN and long numbers out of a report sentence; it is not a full de-identifier. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const isNode = typeof module !== 'undefined' && module.exports;
  const VERSION = 'pseudo-1.4.2'; // 1.4.2: fix2 audit B N-2; 1.4.1: fixes audit FB-2, FB-3
  const LABEL = 'Pseudonymized — not de-identified';
  const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O or U, so IDs are easy to read back
  const ID_RE = /^ALA-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/;
  const CROSSWALK_SHEET = 'Patients';
  const EXAMS_SHEET = 'Exams';

  function randomBytes(n) {
    if (root.crypto && typeof root.crypto.getRandomValues === 'function') return root.crypto.getRandomValues(new Uint8Array(n));
    if (isNode) return new Uint8Array(require('crypto').randomBytes(n));
    throw new Error('No secure random number source is available, so study IDs cannot be made.');
  }
  // 8 characters from 40 random bits (5 bits each)
  function randomId(rng) {
    const b = (rng || randomBytes)(5); let bits = 0n;
    for (const x of b) bits = (bits << 8n) | BigInt(x & 255);
    let s = ''; for (let i = 7; i >= 0; i--) s += ALPHA[Number((bits >> BigInt(i * 5)) & 31n)];
    return 'ALA-' + s;
  }

  // a crosswalk: MRN -> study ID; `source` says whether IDs were made here or loaded from a file
  function create(opts) {
    opts = opts || {};
    return { version: VERSION, createdAt: (opts.now || (() => new Date().toISOString()))(), patients: new Map(), byId: new Map(), loaded: 0, made: 0, rng: opts.rng || null, savedSize: 0, loadedFrom: '' };
  }
  function assign(cw, mrns) {
    for (const m of mrns) {
      const mrn = String(m);
      if (!mrn || cw.patients.has(mrn)) continue;
      let id, tries = 0;
      do { id = randomId(cw.rng); if (++tries > 1000) throw new Error('Could not make a unique study ID.'); } while (cw.byId.has(id));
      cw.patients.set(mrn, id); cw.byId.set(id, mrn); cw.made++;
    }
    return cw;
  }
  const studyId = (cw, mrn) => (cw && cw.patients.get(String(mrn))) || '';
  // true when every MRN of the cohort has an ID that is in a crosswalk the user saved or loaded
  function unsaved(cw) { return !!cw && cw.patients.size > cw.savedSize; }
  function markSaved(cw) { cw.savedSize = cw.patients.size; }

  // the crosswalk file: identifiable on purpose; kept apart from the export
  function tables(cw, exams) {
    const about = { cols: ['Item', 'Value'], rows: [
      ['File', 'ALA crosswalk: study ID to MRN. IDENTIFIABLE.'],
      ['Keep apart', 'Keep this file apart from the research export, where identifiable data may be kept. Anyone with both files can link the export back to patients.'],
      ['Study IDs', 'Random. Not made from the MRN (not a hash), so they cannot be turned back into an MRN without this file.'],
      ['Reuse', 'Load this file on the Export page before a later export to give the same patients the same study IDs.'],
      ['Patients', String(cw.patients.size)],
      ['Made', cw.createdAt],
      ['Module', VERSION],
    ] };
    const pats = { cols: ['Study ID', 'MRN'], rows: [...cw.patients.entries()].map(([m, id]) => [id, m]).sort((a, b) => (a[0] < b[0] ? -1 : 1)) };
    const out = [{ name: 'About', table: about }, { name: CROSSWALK_SHEET, table: pats }];
    if (exams && exams.rows.length) out.push({ name: EXAMS_SHEET, table: exams });
    return out;
  }

  // load a crosswalk saved earlier (a workbook read by TalRead: { order, sheets: { name: { rows } } })
  function fromBook(book, opts) {
    const sh = book && book.sheets ? (book.sheets[CROSSWALK_SHEET] || book.sheets[(book.order || [])[0] === 'About' ? (book.order || [])[1] : (book.order || [])[0]]) : null;
    if (!sh || !sh.rows || !sh.rows.length) return { ok: false, error: 'This file has no "Patients" sheet with study IDs and MRNs.' };
    const head = sh.rows[0].map((x) => String(x == null ? '' : x).trim().toLowerCase());
    const ci = head.indexOf('study id'), cm = head.indexOf('mrn');
    if (ci < 0 || cm < 0) return { ok: false, error: 'The "Patients" sheet needs the columns "Study ID" and "MRN".' };
    const cw = create(opts); const errors = [];
    sh.rows.slice(1).forEach((r, i) => {
      const id = String(r[ci] == null ? '' : r[ci]).trim().toUpperCase(); const mrn = String(r[cm] == null ? '' : r[cm]).trim();
      if (!id && !mrn) return;
      const row = i + 2;
      if (!ID_RE.test(id)) { errors.push(`row ${row}: "${id}" is not a study ID made by this tool`); return; }
      if (!mrn) { errors.push(`row ${row}: no MRN`); return; }
      if (cw.byId.has(id)) { errors.push(`row ${row}: study ID ${id} is given twice`); return; }
      if (cw.patients.has(mrn)) { errors.push(`row ${row}: an MRN is given twice`); return; }
      cw.patients.set(mrn, id); cw.byId.set(id, mrn); cw.loaded++;
    });
    if (errors.length) return { ok: false, error: `The crosswalk was not loaded: ${errors.slice(0, 5).join('; ')}${errors.length > 5 ? `; and ${errors.length - 5} more` : ''}.` };
    if (!cw.patients.size) return { ok: false, error: 'The crosswalk has no rows.' };
    cw.savedSize = cw.patients.size;
    // the exam IDs this crosswalk was saved with (Exam ID -> Report ID); null when the file has no Exams sheet
    cw.exams = null;
    const ex = book.sheets[EXAMS_SHEET];
    if (ex && ex.rows && ex.rows.length) {
      const h = ex.rows[0].map((x) => String(x == null ? '' : x).trim().toLowerCase()); const ie = h.indexOf('exam id'), ir = h.indexOf('report id');
      if (ie >= 0 && ir >= 0) { cw.exams = new Map(); for (const r of ex.rows.slice(1)) { const e = String(r[ie] == null ? '' : r[ie]).trim(); if (e) cw.exams.set(e, String(r[ir] == null ? '' : r[ir]).trim()); } }
    }
    return { ok: true, cw };
  }
  // true when the crosswalk lists exactly the exam IDs of this build (the Exams table the export would write)
  function examsMatch(cw, examsTable) {
    if (!cw || !cw.exams || !examsTable) return false;
    const cols = examsTable.cols.map((c) => String(c).toLowerCase()); const ie = cols.indexOf('exam id'), ir = cols.indexOf('report id');
    if (ie < 0 || ir < 0 || examsTable.rows.length !== cw.exams.size) return false;
    return examsTable.rows.every((r) => cw.exams.get(String(r[ie])) === String(r[ir]));
  }

  // What scrub() takes out of a report sentence, in words (the export's About sheet and the page quote it). It states the
  // limits too, so the export does not claim more than the code does.
  const SCRUB_TEXT = 'In each sentence the patient\'s own MRN was replaced by the study ID: wherever it stands alone when it has 5 or more characters and a digit (also with hyphens, spaces, dots, underscores or slashes added or left out between its characters, but not where it reads as a date, and without leading zeros when 5 or more digits remain), and after an MRN label whatever its length. After a label ("MRN", "MR #", "MR No.", "Med Rec #", "medical record number", also followed by "no.", "#:", "=", "(" or "is"), any other value was replaced when it has 5 or more digits, has letters and digits and 5 or more characters, or is 4 or more capital letters after ":", "#", "-" or "is". Phone numbers (555-123-4567, (555) 123-4567, 555.123.4567, 555 123 4567, 555/123-4567, with or without +1, and 555-0199 when a word such as call, phone, tel, ext, pager or fax comes up to 40 characters before it), SSN-shaped numbers (123-45-6789, 123 45 6789) and runs of 6 or more digits were replaced. Shorter numbers, number ranges, a shorter or letters-only MRN standing alone, an MRN glued to letters or written with commas, SSNs written with dots, dates and sizes are kept. Study IDs already in the text are kept whole. Before these rules run, full-width characters, every kind of dash or minus sign, no-break or thin spaces and zero-width characters are read as their plain forms (so the exported sentence shows plain hyphens and spaces).';
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // a match that stands alone: not inside a longer word or number, and not part of a decimal, a date or a hyphenated number
  const alone = (core) => new RegExp(`(?<![A-Za-z0-9])(?<!\\d[.,/-])${core}(?![A-Za-z0-9])(?![.,/-]\\d)`, 'gi');
  const MRN_LABEL = String.raw`\b(MRN|MR\s?#|MR\s?No(?:\.|(?![A-Za-z]))|Med\.?\s?Rec(?:ord)?\.?(?:\s?(?:#|No\.?|number))?|medical record(?:\s+(?:number|no\.?|#))?)`;
  // the value after a label: a word or number (with hyphens), then more digit groups after a space or hyphen that do not start a date
  // fixes audit FB-2: also "SYN - 77011". fix2 audit B N-2: the spaced hyphen joins only a letters-only prefix to one whole
  // digit group that is not the start of a date, so "MRN 12345 - 2021-03-01" and "MRN SYN-77012 - 450 mL" keep the date and amount
  const VALUE = String.raw`([A-Za-z]+\s+-\s+\d{3,}(?!\d)(?![-./]\d)|[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*(?:[ -]\d+(?!\d)(?![-./]\d))*)`;
  // between the label and the value: "no." or "number", then any of ":", "#", "=", "(" or "-", or "is" ("MRN#: ", "MRN no. ", "MRN (", "MRN=")
  const SEP = String.raw`(\s*(?:(?:no\.?|number)(?![A-Za-z])\s*)?(?:[:#=(-]+|\bis\b)?\s*)`;
  const LABEL_RE = new RegExp(`${MRN_LABEL}${SEP}${VALUE}`, 'gi');
  // a study ID already in the text (exam and aneurysm IDs start with it); kept whole so the number rules never cut it
  const STUDY_IN_TEXT = /ALA-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}(?![0-9A-Za-z])/g;
  // a date written with the same digits as an MRN ("2024-03-01" for MRN 20240301) is kept as a date
  const DATE_SHAPE = /^(?:\d{4}[-. ]\d{1,2}[-. ]\d{1,2}|\d{1,2}[-. ]\d{1,2}[-. ]\d{4})$/;
  const norm = (x) => String(x).replace(/[-. _/]/g, '').toLowerCase();
  // Phase 7 B5: text from word processors carries look-alike characters. Before the rules run, full-width letters,
  // digits and signs become plain ones, every kind of dash or minus becomes "-", no-break and thin spaces become a space,
  // and zero-width characters are dropped, so "SYN–77011", "SYN 77011" or "555–123–4567" are found too.
  const plainChars = (x) => String(x)
    .replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63]/g, '-')
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u180E]/g, '')
    // fixes audit FB-3: every Unicode space above, and Arabic-Indic, extended Arabic-Indic and Devanagari digits
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
    .replace(/[\u0966-\u096F]/g, (c) => String(c.charCodeAt(0) - 0x0966));
  const OWN = '\uE000'; // stands for the study ID until the number rules have run, so they never cut into it
  // take the patient's own MRN, labelled MRNs, runs of 6 or more digits (accession numbers) and phone- or SSN-shaped numbers out of a sentence
  function scrub(text, mrn, id) {
    let s = plainChars(String(text == null ? '' : text).replace(/[\uE000-\uE0FF]/g, ''));
    const kept = []; s = s.replace(STUDY_IN_TEXT, (x) => { kept.push(x); return String.fromCharCode(0xE001 + Math.min(kept.length - 1, 0xFE)); });
    const m = plainChars(String(mrn == null ? '' : mrn)).trim();
    const put = id || '[patient]';
    const mn = norm(m); const mDigits = /^\d+$/.test(mn);
    const isOwn = (v) => !!mn && (norm(v) === mn || (mDigits && /^[\d -]+$/.test(v) && norm(v).replace(/^0+/, '') === mn.replace(/^0+/, '')));
    // a value written after an MRN label, whoever it belongs to; a value too short to be a record number is left
    // (so "MR #2", "medical record 2019" and "MRN 4 mm" stay)
    s = s.replace(LABEL_RE, (all, lab, sep, v) => {
      if (isOwn(v)) return `${lab}${sep}${OWN}`;
      const digits = v.replace(/\D/g, '').length, plain = v.replace(/[- ]/g, '');
      const isId = digits >= 5 || (digits && /[A-Za-z]/.test(v) && plain.length >= 5 && (!/\s/.test(v) || /^[A-Za-z]+ \d{4,}$/.test(v))) || (/^[A-Z]{4,}$/.test(v) && /[:#=(-]|\bis\b/i.test(sep));
      return isId ? `${lab}${sep}[MRN]` : all;
    });
    // the patient's own MRN where it stands alone, only when it is long enough not to be a size, a year or anatomy
    if (mn && mn.length >= 5 && (/\d/.test(mn))) {
      const core = (x) => x.split('').map(esc).join('(?:\\s+-\\s+|[-. _/])?'); // fixes audit FB-2: a hyphen with spaces around it too
      // also with hyphens, spaces or dots left out or added between its characters ("SYN12345" or "SYN 12345" for SYN-12345)
      const own = (x) => (DATE_SHAPE.test(x) ? x : OWN);
      s = s.replace(alone(core(mn)), own);
      if (mDigits) { const nz = mn.replace(/^0+/, ''); if (nz !== mn && nz.length >= 5) s = s.replace(alone(core(nz)), own); }
    }
    // dates (2024-03-01, 3/1/2024) and sizes stay: exam dates are in the export anyway
    s = s
      .replace(/(?:(?<![\w.])\+?1[-. ]?(?:\(\d{3}\)\s?|\d{3}[-. /])|\(\d{3}\)\s?|(?<![\d.])\b\d{3}[-. /])\d{3}[-. ]\d{4}\b(?!\.\d)/g, '[number]')
      // a 7-digit phone number only shortly after a word that says it is one, so ranges such as "b-value 500-1000" stay
      .replace(/(?<=\b(?:call|called|phone|telephone|tel|ph|ext|extension|pager|page|paged|cell|mobile|fax|contact|x)\b[^\n]{0,40})(?<![\d.\/-])\b[2-9]\d{2}-\d{4}\b(?![-./]\d)/gi, '[number]')
      .replace(/(?<![\d.])\b\d{3}[- ]\d{2}[- ]\d{4}\b/g, '[number]')
      .replace(/(?<![\d.])\d{6,}(?!\.\d)/g, '[number]');
    return s.replace(/\uE000/g, put).replace(/[\uE001-\uE0FF]/g, (c) => kept[c.charCodeAt(0) - 0xE001] || '');
  }

  const api = { VERSION, LABEL, ID_RE, CROSSWALK_SHEET, EXAMS_SHEET, SCRUB_TEXT, randomId, create, assign, studyId, unsaved, markSaved, tables, fromBook, examsMatch, scrub };
  ALA.pseudo = api;
  if (isNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
