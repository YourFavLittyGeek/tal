/* A small xlsx writer with styles: frozen header, filters, column widths, date formats and highlighted flags.
   No libraries. Works in the browser and in Node 18+. */
(function (root) {
  const DAY = 86400000;
  const enc = new TextEncoder();
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crcUpdate(c, u8) { for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return c; }
  function crc32(u8) { return (crcUpdate(0xffffffff, u8) ^ 0xffffffff) >>> 0; }
  const tick = () => new Promise((r) => setTimeout(r, 0));
  // one zip entry from a stream of text pieces: each piece is encoded and compressed as it comes, so the whole sheet never sits in memory as text
  async function entry(name, pieces) {
    let c = 0xffffffff, rawLen = 0, body;
    const canZ = typeof CompressionStream !== 'undefined' && typeof Response !== 'undefined';
    let cs = null, w = null, outP = null;
    if (canZ) { try { cs = new CompressionStream('deflate-raw'); w = cs.writable.getWriter(); outP = new Response(cs.readable).arrayBuffer(); } catch (e) { cs = null; } }
    const keep = [];
    for await (const p of pieces) {
      if (!p) continue;
      const u8 = typeof p === 'string' ? enc.encode(p) : p;
      c = crcUpdate(c, u8); rawLen += u8.length;
      if (cs) { await w.ready; w.write(u8); } else keep.push(u8);
    }
    if (cs) { await w.close(); body = new Uint8Array(await outP); }
    else { body = new Uint8Array(rawLen); let o = 0; for (const u of keep) { body.set(u, o); o += u.length; } }
    return { name: enc.encode(name), crc: (c ^ 0xffffffff) >>> 0, rawLen, body, method: cs ? 8 : 0 };
  }
  const TOOBIG = 'The file would be over 4 GB, which is more than an .xlsx or .zip file can hold here. Save fewer columns, or save the table as .csv.';
  function zip(entries) {
    const parts = [], central = [];
    let off = 0;
    for (const f of entries) if (f.rawLen > 0xfffffffe) throw new Error(TOOBIG);
    if (entries.reduce((t, f) => t + f.body.length + 2 * f.name.length + 76, 22) > 0xfffffffe) throw new Error(TOOBIG);
    const dosTime = 0, dosDate = ((2026 - 1980) << 9) | (12 << 5) | 15;
    for (const f of entries) {
      const { name, crc, body, rawLen, method } = f;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true); lh.setUint32(18, body.length, true); lh.setUint32(22, rawLen, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, body);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, body.length, true); ch.setUint32(24, rawLen, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), name);
      off += 30 + name.length + body.length;
    }
    const cdSize = central.reduce((s, p) => s + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }
  const esc = (s) => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  // style ids, matching cellXfs below
  const ST = { base: 0, head: 1, date: 2, dtime: 3, flag: 4, abn: 5, dim: 6, wrap: 7, dateDim: 8, dtimeDim: 9 };
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFC0143C"/><name val="Calibri"/><family val="2"/></font><font><i/><sz val="11"/><color rgb="FF7F8C99"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0A2540"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF1CC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="164" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="165" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  // yields the sheet as text pieces of a few thousand rows; onRows(n) reports progress
  async function* sheetXml(t, onRows) {
    const meta = t.meta || {};
    const head = t.head, rows = t.rows;
    const nCols = Math.max(head.length, ...rows.slice(0, 1).map((r) => r.length));
    let out = [];
    const conv = t.conv || null;
    const fc = Math.min(meta.freezeCols || 0, Math.max(0, nCols - 1));
    const pane = fc ? `<pane xSplit="${fc}" ySplit="1" topLeftCell="${col(fc)}2" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="${col(fc)}2" sqref="${col(fc)}2"/>` : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>';
    out.push(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${col(Math.max(0, nCols - 1))}${rows.length + 1}"/><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`);
    // widths from the content
    const widths = head.map((h, j) => {
      if (meta.width && meta.wrap) return meta.width;
      let w = Math.min(28, String(h).length + 2);
      for (const r of rows.slice(0, 300)) { const c = conv ? conv(r[j], j) : r[j]; const l = c && typeof c === 'object' ? (c.t ? 17 : 11) : String(c ?? '').length + 1; if (l > w) w = l; }
      return Math.min(meta.wrap ? 80 : 50, Math.max(8, w));
    });
    out.push('<cols>' + widths.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols><sheetData>');
    const cell = (ref, v, s) => {
      if (v == null || v === '') return s ? `<c r="${ref}" s="${s}"/>` : '';
      if (typeof v === 'number') return isFinite(v) ? `<c r="${ref}"${s ? ` s="${s}"` : ''}><v>${v}</v></c>` : '';
      if (typeof v === 'boolean') return `<c r="${ref}" t="b"${s ? ` s="${s}"` : ''}><v>${v ? 1 : 0}</v></c>`;
      if (typeof v === 'object' && 'd' in v) { if (v.d == null) return ''; const tm = v.t && v.d % DAY; return `<c r="${ref}" s="${s === ST.dim ? (tm ? ST.dtimeDim : ST.dateDim) : tm ? ST.dtime : ST.date}"><v>${v.d / DAY + 25569}</v></c>`; }
      let str = String(v); if (str.length > 32000) str = str.slice(0, 32000);
      return `<c r="${ref}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${esc(str)}</t></is></c>`;
    };
    out.push(`<row r="1">${head.map((h, j) => cell(col(j) + 1, h, ST.head)).join('')}</row>`);
    const colRefs = head.map((_, j) => col(j));
    yield out.join(''); out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], n = i + 2;
      const dim = meta.usedCol != null && /^No/.test(String(r[meta.usedCol] ?? ''));
      let line = `<row r="${n}">`;
      for (let j = 0; j < r.length; j++) {
        let s = dim ? ST.dim : 0;
        if (meta.wrap) s = ST.wrap;
        if (j === meta.flagCol && r[j]) s = ST.flag;
        if (j === meta.abnCol && (r[j] === 'H' || r[j] === 'L')) s = ST.abn;
        line += cell((colRefs[j] || col(j)) + n, conv ? conv(r[j], j) : r[j], s);
      }
      out.push(line + '</row>');
      if (out.length >= 4000) { yield out.join(''); out = []; if (onRows) await onRows(4000); }
    }
    out.push('</sheetData>');
    if (rows.length && !meta.noFilter) out.push(`<autoFilter ref="A1:${col(nCols - 1)}${rows.length + 1}"/>`);
    out.push('<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>');
    yield out.join('');
    if (onRows) await onRows(out.length);
  }
  function cleanName(n, used) {
    let s = String(n || 'Sheet').replace(/[\[\]:*?\/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet';
    let k = s, i = 2;
    while (used.has(k.toLowerCase())) { const suf = ` (${i++})`; k = s.slice(0, 31 - suf.length) + suf; }
    used.add(k.toLowerCase());
    return k;
  }
  // tables: [{name, head, rows, meta}], exactly one -> Promise<Uint8Array>
  // TAL writes one sheet per file. A table with more rows than one sheet holds becomes several files: use files() or bundle().
  // opts.onProgress(fraction 0..1)
  const MAXR = 1048575;
  async function build(tables, opts) {
    if (tables.length !== 1) throw new Error('One sheet per file: save each table as its own file.');
    if (tables[0].rows.length > MAXR) throw new Error(`One Excel sheet holds at most ${MAXR.toLocaleString('en-US')} rows below the header; this table has ${tables[0].rows.length.toLocaleString('en-US')}. Save it in parts.`);
    const T = [{ ...tables[0], name: cleanName(tables[0].name, new Set()) }];
    const total = Math.max(1, T.reduce((s, t) => s + t.rows.length, 0));
    let done = 0;
    const prog = opts && opts.onProgress;
    const onRows = async (n) => { done += n; if (prog) prog(Math.min(1, done / total)); await tick(); };
    const files = [];
    files.push({ name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${T.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` });
    files.push({ name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
    const defs = T.map((t, i) => (t.rows.length && !(t.meta || {}).noFilter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(t.name.replace(/'/g, "''"))}'!$A$1:$${col(Math.max(0, t.head.length - 1))}$${t.rows.length + 1}</definedName>` : '')).join('');
    files.push({ name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${T.map((t, i) => `<sheet name="${esc(t.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${defs ? `<definedNames>${defs}</definedNames>` : ''}</workbook>` });
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${T.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${T.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` });
    files.push({ name: 'xl/styles.xml', data: STYLES });
    const entries = [];
    for (const f of files) entries.push(await entry(f.name, [f.data]));
    for (let i = 0; i < T.length; i++) entries.push(await entry(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(T[i], onRows)));
    if (prog) prog(1);
    return zip(entries);
  }
  const slug = (x) => String(x == null ? '' : x).normalize('NFC').replace(/[\x00-\x1f<>:"/\\|?*]+/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60) || 'table';
  // one table per file; a table over the sheet limit is cut into part files, each with the header row
  // -> [{name: 'base.xlsx' or 'base-02-side-table.xlsx', data}]
  async function files(tables, base, opts) {
    const P = [];
    tables.forEach((t, i) => {
      const stem = tables.length === 1 ? base : `${base}-${String(i + 1).padStart(2, '0')}-${slug(t.name)}`;
      const n = Math.max(1, Math.ceil(t.rows.length / MAXR));
      for (let k = 0; k < n; k++) P.push({ file: n === 1 ? `${stem}.xlsx` : `${stem}-part-${k + 1}-of-${n}.xlsx`, t: n === 1 ? t : { ...t, rows: t.rows.slice(k * MAXR, (k + 1) * MAXR) } });
    });
    const total = Math.max(1, P.reduce((s, p) => s + p.t.rows.length, 0)); let before = 0; const out = []; const prog = opts && opts.onProgress;
    for (const p of P) { out.push({ name: p.file, data: await build([p.t], prog ? { onProgress: (f) => prog(Math.min(1, (before + f * p.t.rows.length) / total)) } : undefined) }); before += p.t.rows.length; }
    return out;
  }
  // the same files ready to save: one .xlsx, or a .zip holding one .xlsx per table (browsers block many downloads at once)
  // -> {name, data, mime, files: [names]}
  async function bundle(tables, base, opts) {
    const F = await files(tables, base, opts);
    if (F.length === 1) return { name: F[0].name, data: F[0].data, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', files: [F[0].name] };
    return { name: `${base}.zip`, data: zip(F.map((f) => ({ name: enc.encode(f.name), crc: crc32(f.data), rawLen: f.data.length, body: f.data, method: 0 }))), mime: 'application/zip', files: F.map((f) => f.name) };
  }
  // the files inside a .zip that bundle() wrote (stored, not compressed), so a saved set can be loaded back without unpacking it
  function unbundle(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); const v = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder(); const out = [];
    for (let p = 0; p + 30 <= b.length && v.getUint32(p, true) === 0x04034b50;) {
      const method = v.getUint16(p + 8, true), flags = v.getUint16(p + 6, true), size = v.getUint32(p + 18, true), n = v.getUint16(p + 26, true), e = v.getUint16(p + 28, true); const at = p + 30 + n + e;
      if (method !== 0 || (flags & 8) || at + size > b.length) throw new Error('This .zip was not saved by TAL. Unpack it and choose the files inside.');
      out.push({ name: dec.decode(b.subarray(p + 30, p + 30 + n)), data: b.slice(at, at + size) }); p = at + size;
    }
    if (!out.length) throw new Error('This .zip has no files TAL can read. Unpack it and choose the files inside.');
    return out;
  }
  // CSV as bytes, written in pieces so a very large table never becomes one string longer than the browser allows
  function csvBytes(head, rows, text) {
    const q = (v) => { const x = text ? text(v) : v == null ? '' : String(v); return /[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const parts = [enc.encode('\ufeff' + head.map(q).join(','))];
    for (let i = 0; i < rows.length; i += 5000) { let x = ''; for (let k = i; k < Math.min(rows.length, i + 5000); k++) { x += '\r\n'; const r = rows[k]; for (let j = 0; j < r.length; j++) x += (j ? ',' : '') + q(r[j]); } parts.push(enc.encode(x)); }
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  const api = { build, files, bundle, unbundle, csvBytes, slug, crc32, MAX_ROWS: MAXR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.XlsxW = api;
})(typeof window !== 'undefined' ? window : globalThis);
