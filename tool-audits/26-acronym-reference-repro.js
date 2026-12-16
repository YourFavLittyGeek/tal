// Tool 26 Acronym and reference checker repro checks. Made-up text only. Run: node 26-acronym-reference-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js'));
const chk = (b, r = '') => RT.checkRefs(b, r).out.map((x) => `${x[1]}: ${x[2]}`);
const show = (a) => (a.length ? a.slice(0, 6).join(' || ') + (a.length > 6 ? ` … (${a.length} items)` : '') : '(nothing flagged)');
const R = {};
const refs3 = '1. Smith J. Paper one. Stroke. 2020;51:1-5.\n2. Lee K. Paper two. Neurology. 2021;96:10-20.\n3. Patel R. Paper three. Lancet Neurol. 2019;18:5-9.';
R.ok = show(chk('Intracerebral hemorrhage (ICH) is common [1]. ICH after anticoagulation [2,3] is severe. ICH recurs.', refs3));
R.usedBefore = show(chk('ICH is common. Intracerebral hemorrhage (ICH) was studied. ICH recurs [1-3].', refs3));
// 1 a definition written the other way round is not recognised
R.reversed = show(chk('ICH (intracerebral hemorrhage) is common [1-3]. ICH recurs.', refs3));
// 2 surnames with two capitals are read as undefined acronyms
R.surnames = show(chk('We used the McDonald criteria and the DeLong test [1-3].', refs3));
// 3 numbers in parentheses (counts) are read as citations
R.counts = show(chk('Patients with ICH (8) and SAH (4) were included [1-3]. Intracerebral hemorrhage (ICH) and subarachnoid hemorrhage (SAH).', refs3));
// 4 superscript citations pasted as plain text are not seen
R.superscript = show(chk('Anticoagulation raises risk.1,2 Recurrence is common.3', refs3));
// 5 a reference broken across lines, where the next line starts "2021. ", becomes reference number 2021
{ const r = '1. Smith J. Paper one. Stroke.\n2021. doi:10.1161/STROKE.1\n2. Lee K. Paper two. Neurology. 2021;96:10-20.'; const a = chk('Text [1,2].', r); R.wrapped = `${a.length} items; first: ` + a.slice(0, 3).join(' || '); }
// 6 a citation range of 50 or more is not expanded
R.bigRange = show(chk('Many studies [1-60].', Array.from({ length: 60 }, (_, i) => `${i + 1}. Author${i}. Title. J. 2020.`).join('\n')).filter((x) => /never cited/.test(x)).slice(0, 2).concat([]));
// 7 author-year: "In 2019" read as a citation; "Müller" not read
{ const r = 'Smith J. A paper. Stroke. 2019;50:1.\nMüller A. Another. Neurology. 2020;94:2.'; R.authorYear = show(chk('Smith et al. (2019) showed this. In 2019 the guideline changed. Müller (2020) disagreed.', r)); }
// 8 DOI with a final full stop is flagged as Check
R.doiDot = show(chk('Text [1].', '1. Smith J. Title. Stroke. 2020;51:1-5. doi:10.1161/STROKE.120.031234.'));
// speed
{ const body = Array.from({ length: 3000 }, (_, i) => `Intracerebral hemorrhage (ICH${i % 30}) was seen in group ${i} [${(i % 200) + 1}].`).join(' '); const r = Array.from({ length: 200 }, (_, i) => `${i + 1}. Author${i} X. Title ${i}. J. 2020;${i}:1. doi:10.1000/x${i}`).join('\n'); const t0 = Date.now(); RT.checkRefs(body, r); R.speed = `${(body.length / 1000).toFixed(0)}k characters, 200 references in ${Date.now() - t0} ms`; }
for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
