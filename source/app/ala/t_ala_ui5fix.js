// ALA Phase 5 audit fixes: page test in a simulated browser (jsdom), on the built page. Made-up data only.
// Covers the page side of P5-2 (cancelled save), P5-3 (reasonless confirmation), P5-4 (same-report merge) and
// P5-5 (separation label and result), and the low items P5-10 and P5-11 (not-used values, dashboard notes), the L4 warning and its "check" badge beside the value (fix4). Run from the folder that holds the built index.html: node ala/t_ala_ui5fix.js
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = []; const saved = [];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const okBridge = { use: async (k) => (k === 'downloads' ? { save: async (f) => { saved.push(f); } } : null) };
const cancelBridge = { use: async (k) => (k === 'downloads' ? { save: async () => { const e = new Error('declined'); e.code = 'declined'; throw e; } } : null) };
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m)); w.claude = okBridge; } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)];
const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const main = () => $('#rt-main').textContent;
const prob = () => ($('.ala-prob') ? $('.ala-prob').textContent : '');
const ROWS = [
  ['MRN', 'Exam Date', 'Modality', 'Report'],
  ['SYN-A', '2022-01-10', 'CTA', 'There is a 5 mm saccular aneurysm of the left MCA bifurcation.'],
  ['SYN-A', '2023-01-10', 'CTA', 'The left MCA bifurcation aneurysm has enlarged, now measuring 6 mm.'],
  ['SYN-A', '2024-06-10', 'CTA', 'Status post coil embolization of the left MCA bifurcation aneurysm on 2024-03-01.'],
  ['SYN-A', '2024-09-10', 'CTA', 'The coiled left MCA bifurcation aneurysm is completely occluded.'],
  ['SYN-B', '2022-02-01', 'CTA', 'There is a 4 mm aneurysm of the left MCA bifurcation. There is also a 3 mm aneurysm of the right posterior communicating artery.'],
  ['SYN-B', '2023-02-01', 'CTA', 'The 4 mm left MCA bifurcation aneurysm is unchanged. The 3 mm right posterior communicating artery aneurysm is unchanged.'],
  ['SYN-C', '2023-03-01', 'MRA', 'There is a 7 mm aneurysm of the basilar tip.'],
  ['SYN-H', '2022-08-01', 'CTA', 'There is a 4 mm aneurysm of the left ICA terminus.'],
  ['SYN-H', '2023-08-01', 'CTA', 'There is a 4 mm aneurysm of the left anterior cerebral artery A1 segment.'],
];
setTimeout(async () => {
  click($('#rt-nav [data-go="view:ala"]'));
  w.ALA.ui.addBook({ order: ['S'], sheets: { S: { rows: ROWS, offset: 0 } } }, { name: 'SYN-p5fix.xlsx', size: 1, sha256: 'b'.repeat(64) });
  w.ALA._state.step = 'columns'; w.RTApp.go('home'); w.RTApp.go('view:ala'); click($('[data-ala=build]'));
  const S = w.ALA._state; const B = S.built;
  ok(!!B && B.longit === B.longitMachine, 'the made-up rows build');
  const anOf = (mrn) => B.longitMachine.patients.find((p) => p.mrn === mrn).aneurysms;
  ok(anOf('SYN-B').length === 2 && anOf('SYN-H').length === 2 && anOf('SYN-A').length === 1, 'made-up data: SYN-B and SYN-H have two aneurysms each, SYN-A one');
  click($('[data-ala-step=review]'));
  $('#ala-ini').value = 'ab'; click($('[data-ala=rv-ini]'));
  ok(S.review.reviewer === 'AB', 'initials set');
  const pick = (mrn, i) => change($('#ala-rvan'), `${mrn}|${anOf(mrn)[i || 0].aneurysmId}`);
  const opts = () => $$('#ala-rvitem option');

  // P5-4: no merge offered between aneurysms from the same report; offered across exams
  pick('SYN-B', 0);
  ok(!opts().some((o) => o.value.startsWith('merge|')), 'SYN-B: the two aneurysms from the same report are not offered for merging');
  pick('SYN-H', 0);
  ok(opts().some((o) => o.value === 'merge|' + anOf('SYN-H')[1].aneurysmId), 'SYN-H: aneurysms from different exams are offered for merging');

  // P5-5: the separation label and its result
  pick('SYN-A');
  const splits = opts().filter((o) => o.value.startsWith('split|'));
  ok(splits.length === 3 && splits.every((o) => /^Separate from the .* exam on \(this exam and later exams that fit become a separate aneurysm\)$/.test(o.textContent)), 'SYN-A: each separation option says that later exams that fit go with it [' + (splits[0] && splits[0].textContent) + ']');
  const obs1 = anOf('SYN-A')[0].observations[1].obsId;
  change($('#ala-rvitem'), 'split|' + obs1); $('#ala-rvwhy').value = 'exam 1 shows a different aneurysm';
  click($('[data-ala=rv-decide]'));
  const As = B.longit.patients.find((p) => p.mrn === 'SYN-A').aneurysms;
  ok(As.length === 2 && As.some((a) => a.observations.length === 3), `one separation gives two aneurysms (exam 1 alone; exams 2 to 4 together): ${As.length}`);
  ok(anOf('SYN-A').length === 1, 'the software result keeps one aneurysm');

  // P5-3: a reasonless confirmation is accepted only where it agrees with the software
  pick('SYN-C'); change($('#ala-rvitem'), 'an|treatment'); change($('#ala-rvval'), 'confirmed'); $('#ala-rvwhy').value = '';
  const n0 = S.review.decisions.length; click($('[data-ala=rv-decide]'));
  ok(S.review.decisions.length === n0 && /reason/i.test(prob()), 'confirming treatment of SYN-C (no treatment found) with no reason is refused');
  pick('SYN-H', 1); change($('#ala-rvitem'), 'an|identification'); change($('#ala-rvval'), 'confirmed'); $('#ala-rvwhy').value = '';
  click($('[data-ala=rv-decide]'));
  ok(S.review.decisions.length === n0 + 1, 'confirming an identification the software gives needs no reason');
  ok(/agrees with the software \(no reason needed\)/.test(main()) && !$$('td').some((t) => t.textContent === 'confirmed' && t.previousElementSibling && t.previousElementSibling.textContent === 'AB'), 'the reason column says "agrees with the software (no reason needed)", not "confirmed"');

  // P5-10 / P5-11: a value that cannot count is shown as not used, and the dashboard says what re-runs the analysis
  pick('SYN-B', 0);
  ok(![...d.querySelectorAll('#ala-rvitem option')].some((o) => o.value === 'an|postStatus'), 'untreated SYN-B is not offered a status after treatment');
  change($('#ala-rvitem'), 'an|growth'); change($('#ala-rvval'), 'confirmed'); $('#ala-rvwhy').value = 'looked bigger';
  const n1 = S.review.decisions.length; click($('[data-ala=rv-decide]'));
  ok(S.review.decisions.length === n1 + 1, 'growth confirmed on SYN-B (category: no change) is accepted as a decision');
  pick('SYN-B', 0);
  ok(/review decision not used \(see "Not used" below\)/.test(main()) && /not an enlargement/.test(main()), 'its row shows "review decision not used" and the Not used list says why');
  click($('[data-ala-step=dash]'));
  ok(/re-run the analysis/.test(main()) && /does not recompute the category before treatment/.test(main()), 'the dashboard note says which decisions re-run the analysis and that a reviewed treatment does not');
  ok(/conflicts? not used/.test(main()), 'the dashboard review line counts the decision that is not used');
  ok(/does not re-run this category/.test(main()), 'the category rows carry the note that they are not re-run by a reviewed treatment');
  ok(/rejecting an aneurysm leaves it out of the after-review counts/.test(main()), 'the dashboard note says that rejecting an aneurysm leaves it out of the counts (audit wording note)');
  click($('[data-ala-step=review]'));

  // L4: a reviewed treatment date earlier than an untreated exam is used, with a warning on the page
  const a3 = S.built.longit.patients.find((p) => p.mrn === 'SYN-A').aneurysms.find((x) => x.observations.length === 3);
  change($('#ala-rvan'), `SYN-A|${a3.aneurysmId}`); change($('#ala-rvitem'), 'an|treatmentDate'); change($('#ala-rvval'), '2022-06-01'); $('#ala-rvwhy').value = 'typed from a clinic letter';
  const n2 = S.review.decisions.length; click($('[data-ala=rv-decide]'));
  ok(S.review.decisions.length === n2 + 1 && /Used, but check/.test(main()) && /earlier than an exam \(2023-01-10\)/.test(main()), 'L4: a treatment date of 2022-06-01 on SYN-A is accepted and listed under "Used, but check" with the 2023-01-10 exam');
  // fix4 (audit F1): the warning is shown beside the value, not only in the "Used, but check" list
  const chk = () => $$('.rt-badge').filter((b) => b.textContent === 'check');
  const rvRow = $$('tr').find((tr) => tr.firstElementChild && tr.firstElementChild.textContent === w.ALA.review.FIELDS['value|treatmentDate'].label);
  ok(rvRow && /2022-06-01/.test(rvRow.textContent) && [...rvRow.querySelectorAll('.rt-badge')].some((b) => b.textContent === 'check') && /check: earlier than an exam with no treatment words \(2023-01-10\)/.test(rvRow.textContent), 'fix4: the review table row for the treatment date shows a "check" badge with the 2023-01-10 exam');
  const inForce = $$('tr').filter((tr) => /2022-06-01/.test(tr.textContent) && tr.querySelector('[data-ala-wd]'));
  ok(inForce.length === 1 && [...inForce[0].querySelectorAll('.rt-badge')].some((b) => b.textContent === 'check'), 'fix4: the decision in force for that date carries the "check" badge');
  ok(chk().length === 2, `fix4: no other value on the review page carries a "check" badge (${chk().length} found, 2 expected)`);
  click($(`[data-ala-tl="SYN-A"]`));
  // Phase 7 B3: after a split or merge the page shows each aneurysm under its build label (the software number it came
  // from), so the card is found by that label rather than by the re-run number (changed expectation, justified in
  // docs/ala/PHASE7_ALL_FIXES_REPORT.md)
  const a3Lab = (() => { const R = w.ALA.exporter.relabelOf(S.built).get(`SYN-A|${a3.aneurysmId}`); return R ? `${String(a3.aneurysmId).replace(/-[^-]*$/, '')}-${R.lab}` : a3.aneurysmId; })();
  const tlCards = $$('.rt-card').filter((c) => /Aneurysm timeline:/.test(c.textContent) && new RegExp('Aneurysm timeline: ' + a3Lab + '\\b').test(c.textContent));
  const tlChk = tlCards.length ? [...tlCards[0].querySelectorAll('.rt-badge')].filter((b) => b.textContent === 'check') : [];
  ok(tlCards.length === 1 && tlChk.length === 1 && /reviewed/.test(tlChk[0].parentElement.textContent) && /2022-06-01/.test(tlChk[0].parentElement.textContent) && /compare with the procedure record/.test(tlCards[0].textContent), 'fix4: the aneurysm timeline shows the reviewed treatment date 2022-06-01 with a "check" badge');
  ok(chk().length === 1, `fix4: only that one value on the timeline page carries a "check" badge (${chk().length} found)`);
  click($('[data-ala-step=dash]'));
  ok(/1 reviewed value used with a warning to check/.test(main()), 'L4: the dashboard review line counts the value used with a warning');
  click($('[data-ala-step=review]'));

  // P5-2: a cancelled save is not shown as saved
  w.claude = cancelBridge;
  click($('[data-ala=rv-save]')); for (let i = 0; i < 40 && !/Not saved/.test(prob()); i++) await wait(25);
  ok(/Not saved/.test(prob()) && /still only on this page/.test(prob()) && !/session file saved/.test(main()), 'a cancelled save shows "Not saved" and no "saved" message [' + prob().slice(0, 80) + ']');
  ok(w.ALA.review.unsaved(S.review) && /not saved yet/.test(main()), 'after the cancelled save the decisions still show as not saved yet');
  ok(S.review.audit[S.review.audit.length - 1].action === 'session-save-not-done', 'the audit trail records that the save was not done');
  // a save that goes through
  w.claude = okBridge; const nSaved = saved.length;
  click($('[data-ala=rv-save]')); for (let i = 0; i < 40 && saved.length === nSaved; i++) await wait(25);
  await wait(30);
  ok(saved.length === nSaved + 1 && !w.ALA.review.unsaved(S.review) && /session file saved/.test(main()), 'a save that goes through clears "not saved yet"');
  // a new decision, then a cancelled save: Clear all still warns
  pick('SYN-C'); change($('#ala-rvitem'), 'an|side'); change($('#ala-rvval'), 'midline'); $('#ala-rvwhy').value = 'basilar is midline';
  click($('[data-ala=rv-decide]'));
  w.claude = cancelBridge; click($('[data-ala=rv-save]')); for (let i = 0; i < 40 && !/Not saved/.test(prob()); i++) await wait(25);
  click($('[data-ala-step=files]')); click($('[data-ala=clear]'));
  ok(S.sources.length > 0 && /Press Clear all again/.test(main()), 'after a cancelled save, Clear all still warns first');

  ok(!/undefined|NaN|\[object Object\]/.test(main()), 'no "undefined", "NaN" or "[object Object]" on the page');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, 400);
