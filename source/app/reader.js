/* TAL file reader: reads Excel or CSV files into plain rows.
   Big files are read in a background worker so the page keeps responding; if the browser
   does not allow a worker, the same code runs on the page instead.
   mode 'raw': cell values as stored (dates stay Excel serial numbers), like sheet_to_json raw.
   mode 'iso': date cells become "YYYY-MM-DD" (or "YYYY-MM-DD hh:mm") text. */
(function (root) {
  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (ms) => { const d = new Date(ms); const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; return ms % DAY ? `${day} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : day; };

  function sheetRows(XLSX, ws, mode) {
    const ref = ws && ws['!ref']; if (!ref) return { rows: [], offset: 0 };
    const R = XLSX.utils.decode_range(ref);
    const dense = Array.isArray(ws);
    const nC = R.e.c - R.s.c + 1;
    const rows = new Array(R.e.r - R.s.r + 1);
    const dateFmt = new Map();
    const isDate = (z) => { if (!z) return false; let b = dateFmt.get(z); if (b == null) { b = !!XLSX.SSF.is_date(z); dateFmt.set(z, b); } return b; };
    for (let r = R.s.r; r <= R.e.r; r++) {
      const src = dense ? ws[r] : null;
      const row = new Array(nC);
      for (let c = 0; c < nC; c++) {
        const cell = dense ? (src ? src[R.s.c + c] : null) : ws[XLSX.utils.encode_cell({ r, c: R.s.c + c })];
        let v = null;
        if (cell && cell.t !== 'e' && cell.t !== 'z') {
          v = cell.v === undefined ? null : cell.v;
          if (mode === 'iso') {
            if (cell.t === 'n' && isDate(cell.z)) v = isoOf(Math.round((v - 25569) * DAY));
            else if (cell.t === 'd') v = isoOf(+new Date(v));
          }
        }
        row[c] = v;
      }
      rows[r - R.s.r] = row;
      if (dense) ws[r] = null; // let the parsed cells go as we go
    }
    return { rows, offset: R.s.r };
  }

  /* Text files (CSV, TSV, TXT): the spreadsheet library reads bytes without a byte-order mark
     as Latin-1, which garbles UTF-8 text (é became Ã©). So decode here: UTF-8 when the bytes
     are valid UTF-8 (pure ASCII included), otherwise Windows-1252, the usual "CSV" from Excel
     on Windows. UTF-16 files (with their mark) and browsers without TextDecoder keep the
     library's own reading. Returns { str, encoding } (str null for plain ASCII) or null. */
  function decodeText(buf) {
    if (typeof TextDecoder === 'undefined') return null;
    const b = new Uint8Array(buf);
    if (b.length >= 2 && ((b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0xFE && b[1] === 0xFF))) return null;
    const bom = b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF;
    // plain ASCII reads the same either way, so keep the library's faster byte reading for it
    let ascii = !bom; for (let i = 0; ascii && i < b.length; i++) if (b[i] > 0x7F) ascii = false;
    if (ascii) return { str: null, encoding: 'utf-8' };
    try {
      const str = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bom ? b.subarray(3) : b);
      return { str, encoding: bom ? 'utf-8-bom' : 'utf-8' };
    } catch (e) { /* not UTF-8 */ }
    let dec;
    try { dec = new TextDecoder('windows-1252'); } catch (e) { return null; }
    return { str: dec.decode(b), encoding: 'windows-1252' };
  }

  // buf: ArrayBuffer. Returns { order: [names], sheets: { name: { rows, offset } }, encoding? }
  // encoding is set for text files only: 'utf-8', 'utf-8-bom' or 'windows-1252'.
  function readBuffer(XLSX, buf, opts) {
    const o = opts || {};
    const prog = o.onProgress || (() => {});
    prog({ stage: 'open', pct: 5 });
    const ro = { raw: !!o.isText, dense: true, cellDates: false, cellNF: o.mode === 'iso', cellHTML: false, cellText: false, cellStyles: false, sheetStubs: false };
    const text = o.isText ? decodeText(buf) : null;
    const wb = text && text.str != null ? XLSX.read(text.str, Object.assign({ type: 'string' }, ro)) : XLSX.read(new Uint8Array(buf), Object.assign({ type: 'array' }, ro));
    const order = wb.SheetNames.slice();
    const sheets = {};
    order.forEach((n, i) => {
      prog({ stage: 'sheet', name: n, pct: 60 + Math.round((i / order.length) * 35) });
      sheets[n] = sheetRows(XLSX, wb.Sheets[n], o.mode);
      wb.Sheets[n] = null;
    });
    prog({ stage: 'done', pct: 100 });
    const out = { order, sheets };
    if (text) out.encoding = text.encoding;
    return out;
  }

  /* ---------- background worker ---------- */
  const WORKER_MAIN = `
    self.onmessage = function (e) {
      var m = e.data;
      try {
        var out = TalRead.readBuffer(self.XLSX, m.buf, { isText: m.isText, mode: m.mode, onProgress: function (p) { self.postMessage({ progress: p }); } });
        self.postMessage({ ok: true, out: out });
      } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err) }); }
    };
    self.postMessage({ ready: true });`;
  let workerUrl = null, workerBroken = false;
  function srcOf(id) { const el = typeof document !== 'undefined' && document.getElementById(id); return el ? el.textContent : ''; }
  function makeWorker() {
    if (workerBroken || typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return null;
    try {
      if (!workerUrl) {
        const xs = srcOf('tal-src-xlsx'), rs = srcOf('tal-src-reader');
        if (!xs || !rs) { workerBroken = true; return null; }
        workerUrl = URL.createObjectURL(new Blob([xs, '\n;', rs, '\n;', WORKER_MAIN], { type: 'text/javascript' }));
      }
      return new Worker(workerUrl);
    } catch (e) { workerBroken = true; return null; }
  }
  function inWorker(buf, opts) {
    return new Promise((resolve, reject) => {
      const w = makeWorker();
      if (!w) return reject({ fallback: true });
      let ready = false;
      const t = setTimeout(() => { if (!ready) { workerBroken = true; w.terminate(); reject({ fallback: true }); } }, 4000);
      w.onmessage = (e) => {
        const m = e.data || {};
        if (m.ready) { ready = true; clearTimeout(t); return; }
        if (m.progress) { if (opts.onProgress) opts.onProgress(m.progress); return; }
        w.terminate();
        if (m.ok) resolve(m.out); else reject(new Error(m.error));
      };
      w.onerror = (e) => {
        clearTimeout(t); w.terminate();
        if (!ready) { workerBroken = true; reject({ fallback: true }); }
        else reject(new Error('The file is too big for this browser tab to open. Try a smaller export, or save it as CSV first.'));
        if (e && e.preventDefault) e.preventDefault();
      };
      w.postMessage({ buf, isText: opts.isText, mode: opts.mode });
    });
  }
  const nextFrame = () => new Promise((r) => setTimeout(r, 30));

  // file: a File (or anything with name and arrayBuffer()). opts: { mode, onProgress }
  async function readFile(file, opts) {
    const o = Object.assign({ mode: 'raw' }, opts || {});
    const XLSX = root.XLSX;
    if (!XLSX) throw new Error('The spreadsheet reader did not load. Reload the page.');
    o.isText = /\.(csv|txt|tsv)$/i.test(file.name || '');
    const prog = o.onProgress || (() => {});
    prog({ stage: 'load', pct: 2, size: file.size });
    // small files are quick on the page; bigger ones go to the worker
    if ((file.size || 0) > (o.workerFrom != null ? o.workerFrom : 1.5e6)) {
      try { const buf = await file.arrayBuffer(); return await inWorker(buf, o); }
      catch (e) { if (!e || !e.fallback) throw e; }
    }
    const buf = await file.arrayBuffer();
    await nextFrame();
    return readBuffer(XLSX, buf, o);
  }

  const api = { readFile, readBuffer, sheetRows, decodeText, usesWorker: () => !workerBroken && typeof Worker !== 'undefined' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TalRead = api;
})(typeof window !== 'undefined' ? window : globalThis);
