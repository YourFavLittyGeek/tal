/* Test helper: open what TAL saved. A save is one .xlsx with one sheet, or a .zip of such files. */
const X = require('../xlsxw.js'); const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const u8 = (d) => (d instanceof Uint8Array ? d : new Uint8Array(d));
// -> [{name, data}]: the Excel files in a save
function parts(data) { const b = u8(data); try { const p = X.unbundle(b); if (p.every((f) => /\.xlsx$/.test(f.name))) return p; } catch (e) { /* a single .xlsx */ } return [{ name: '', data: b }]; }
// every sheet of a save as one book, and how many sheets each file holds (must be 1)
function book(data, read) { const out = { order: [], sheets: {}, perFile: [] }; for (const p of parts(data)) { const b = read(p.data); out.perFile.push(b.order.length); for (const n of b.order) { out.order.push(n); out.sheets[n] = b.sheets[n]; } } return out; }
// the raw XML text of every Excel file in a save
function xml(data) { return parts(data).map((p) => { const f = path.join(os.tmpdir(), 'tal_t_' + process.pid + '.xlsx'); fs.writeFileSync(f, Buffer.from(p.data)); try { return cp.execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print("\\n".join(z.read(n).decode() for n in z.namelist() if n.startswith("xl/")))', f], { maxBuffer: 1 << 28 }).toString(); } finally { fs.unlinkSync(f); } }).join('\n'); }
module.exports = { parts, book, xml };
