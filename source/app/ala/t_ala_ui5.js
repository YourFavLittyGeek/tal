// ALA Phase 5 page test (Dashboard, Timelines, Review) in a simulated browser (jsdom), on the built page. Made-up data only.
// Run from the folder that holds the built index.html: node ala/t_ala_ui5.js   (needs the jsdom package)
const { JSDOM } = require('jsdom');
const fs = require('fs');
const html = fs.readFileSync('index.test.html', 'utf8');
const errs = []; const saved = [];
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); };
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.org/',
  beforeParse(w) { w.matchMedia = () => ({ matches: true, addEventListener() {} }); w.scrollTo = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.HTMLElement.prototype.scrollIntoView = () => {}; w.onerror = (m) => errs.push(String(m));
    // the claude.ai download bridge, so saved files can be read back by the test
    w.claude = { use: async (k) => (k === 'downloads' ? { save: async (f) => { saved.push(f); } } : null) }; } });
const w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', (e) => errs.push(e.message));
const $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)];
const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const change = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const main = () => $('#rt-main').textContent;
setTimeout(async () => {
  const storeBefore = JSON.stringify(Object.keys(w.localStorage)); const sessBefore = JSON.stringify(Object.keys(w.sessionStorage)); const cookieBefore = d.cookie;
  ok(!!w.ALA && !!w.ALA.review && !!w.ALA.stats && !!w.ALA.ui, 'review and statistics modules load in the built page');
  click($('#rt-nav [data-go="view:ala"]'));
  ok(!/Phase \d/.test(main()) && $$('.ala-steps button').length === 12, 'the page names no build phase and has 12 steps (changed in Phase 6: steps 11 Export and 12 Validation added; changed in Phase 7 C6: phase wording removed)');
  ok($$('.ala-steps button').slice(7).every((b) => b.disabled), 'steps 8 to 10 stay closed before a build');
  click($('[data-ala=sample-findings]')); click($('[data-ala=build]'));
  const S = w.ALA._state; const B = S.built;
  ok(!!B && !!B.longit && B.longitMachine === B.longit && $$('.ala-steps button').every((b) => !b.disabled), 'build opens every step; with no decisions the reviewed analysis is the software analysis');
  const textsBefore = B.reports.map((r) => r.text);
  const machineJson = JSON.stringify(B.longitMachine.patients.map((p) => p.aneurysms.map((a) => [a.aneurysmId, a.category, a.observations.map((o) => o.obsId + o.phase)])));

  // ---------- dashboard ----------
  click($('[data-ala-step=dash]'));
  ok(/8\. Cohort dashboard/.test(main()), 'step 8 opens the dashboard');
  const D0 = w.ALA.stats.dashboard(B, S.review);
  const cell = (label) => { const tr = $$('.ala-dash tr').find((r) => r.cells[0] && r.cells[0].textContent === label); return tr ? [tr.cells[1].textContent, tr.cells[2].textContent] : null; };
  ok(cell('Patients imported')[0] === String(D0.machine.patients) && D0.machine.patients === B.cohort.patients.length, `patients counted once per MRN (${D0.machine.patients})`);
  ok(cell('Reports read')[0] === String(B.reports.length), `reports read = report rows (${B.reports.length})`);
  const anIds = new Set(); for (const p of B.longit.patients) for (const a of p.aneurysms) anIds.add(p.mrn + '|' + a.aneurysmId);
  ok(cell('Aneurysms identified')[0] === String(anIds.size), `aneurysms counted once per aneurysm ID (${anIds.size})`);
  ok(/ of \d+ \(\d+(\.\d)?%\)/.test(cell('Patients with an aneurysm described')[0]), 'rates show a denominator and a percentage [' + cell('Patients with an aneurysm described')[0] + ']');
  ok($$('.ala-dash tr').filter((r) => r.cells.length === 4 && r.cells[3].textContent.trim().length > 10).length >= D0.cohort.length + D0.pre.length + D0.post.length, 'every dashboard row has a definition');
  ok(D0.cohort.every((r) => r.machine === r.reviewed) && !$$('.dash-ch').length, 'with no decisions both columns are the same');
  ok(D0.pre.reduce((n, r) => n + r.machine, 0) === anIds.size, 'pretreatment categories add up to the aneurysm count (one category each)');

  // ---------- timelines ----------
  click($('[data-ala-step=tl]'));
  const tlRows = $$('tr[data-ala-tl]');
  ok(/9\. Timelines/.test(main()) && tlRows.length === B.longit.patients.filter((p) => p.aneurysms.length).length, 'step 9 lists the patients with an aneurysm');
  const multi = B.longit.patients.find((p) => p.aneurysms.length > 1);
  click($(`tr[data-ala-tl="${multi.mrn}"]`));
  ok(/Patient timeline: MRN/.test(main()) && $$('.rt-card h3').filter((h) => /^Aneurysm timeline:/.test(h.textContent)).length === multi.aneurysms.length, `patient ${multi.mrn}: one patient timeline and a separate timeline for each of ${multi.aneurysms.length} aneurysms`);
  const heads = $$('.ala-tlp th').map((t) => t.textContent);
  ok(['Date', 'Modality', 'Finding', 'Measurement', 'Phase'].every((h) => heads.includes(h)), 'timeline columns: Date, Modality, Finding, Measurement, Phase');
  ok($$('.ala-tl tr.tl-pre,.ala-tl tr.tl-post,.ala-tl tr.tl-tx,.ala-tl tr.tl-unc').length > 0 && /before treatment/.test(main()), 'rows are marked by phase');
  const det = $$('.ala-tlp details pre.ala-text'); const rep0 = B.reports.find((r) => r.mrn === multi.mrn && r.text);
  ok(det.length > 0 && det.some((p) => p.textContent === rep0.text), 'the original report text is shown in full and exactly for each exam');

  // ---------- review: initials required ----------
  click($$('[data-ala-rvgo]')[0]);
  ok(S.step === 'review' && /10\. Physician review/.test(main()) && $('#ala-rvan').value === S.rv.an, '"Review this aneurysm" opens step 10 with that aneurysm chosen');
  ok(/not a proven identity/.test(main()) && /IDENTIFIABLE/.test(main()), 'step 10 explains the initials and labels session files identifiable');
  const key = S.rv.an; const [mrn, aid] = key.split('|');
  change($('#ala-rvitem'), 'an|identification');
  change($('#ala-rvval'), 'rejected'); $('#ala-rvwhy').value = 'vessel loop on review';
  click($('[data-ala=rv-decide]'));
  ok(!S.review.decisions.length && /initials/i.test($('.ala-prob').textContent), 'no decision is saved without initials');
  $('#ala-ini').value = '1x'; click($('[data-ala=rv-ini]'));
  ok(!S.review.reviewer && /initials/i.test(main()), 'bad initials are refused');
  $('#ala-ini').value = 'st'; click($('[data-ala=rv-ini]'));
  ok(S.review.reviewer === 'ST', 'initials are set (upper case)');
  // a reason is required for a rejection
  change($('#ala-rvitem'), 'an|identification'); change($('#ala-rvval'), 'rejected'); $('#ala-rvwhy').value = '';
  click($('[data-ala=rv-decide]'));
  ok(!S.review.decisions.length && /reason/i.test($('.ala-prob').textContent), 'a rejection without a reason is refused');
  change($('#ala-rvitem'), 'an|identification'); change($('#ala-rvval'), 'rejected'); $('#ala-rvwhy').value = 'vessel loop on review';
  click($('[data-ala=rv-decide]'));
  ok(S.review.decisions.length === 1 && S.review.decisions[0].value === 'rejected' && S.review.decisions[0].reviewer === 'ST', 'the rejection is saved with initials and reason');
  ok(B.longitMachine === B.longit && JSON.stringify(B.longitMachine.patients.map((p) => p.aneurysms.map((a) => [a.aneurysmId, a.category, a.observations.map((o) => o.obsId + o.phase)]))) === machineJson, 'a value decision does not re-run or change the software analysis');
  click($('[data-ala-step=dash]'));
  const D1 = w.ALA.stats.dashboard(B, S.review);
  ok(D1.machine.aneurysms === D0.machine.aneurysms && D1.reviewed.aneurysms === D0.machine.aneurysms - 1 && cell('Aneurysms identified')[0] === String(D0.machine.aneurysms) && cell('Aneurysms identified')[1].startsWith(String(D0.machine.aneurysms - 1)) && $$('.dash-ch').length > 0, 'the rejection changes only the after-review column, and the row is marked as changed');

  // ---------- review: merge (a link decision re-runs the analysis) ----------
  click($('[data-ala-step=review]'));
  const nBefore = B.longit.patients.find((p) => p.mrn === multi.mrn).aneurysms.length;
  const keyM = `${multi.mrn}|${multi.aneurysms[0].aneurysmId}`;
  change($('#ala-rvan'), keyM);
  const mergeOpt = $$('#ala-rvitem option').find((o) => o.value.startsWith('merge|'));
  ok(!!mergeOpt, 'a patient with two aneurysms offers a merge');
  change($('#ala-rvitem'), mergeOpt.value); $('#ala-rvwhy').value = 'one aneurysm on the images; the side was typed wrongly';
  click($('[data-ala=rv-decide]'));
  const after = B.longit.patients.find((p) => p.mrn === multi.mrn).aneurysms.length;
  ok(after === nBefore - 1 && B.longitMachine.patients.find((p) => p.mrn === multi.mrn).aneurysms.length === nBefore, `the merge re-runs the analysis (${nBefore} to ${after} aneurysms) and the software result keeps ${nBefore}`);
  ok(B.longit.patients.find((p) => p.mrn === multi.mrn).aneurysms.some((a) => a.observations.some((o) => o.linkVerdict === 'reviewed')), 'the merged exam is marked as joined by a reviewer');
  ok(B.reports.every((r, i) => r.text === textsBefore[i]), 'report text is byte-identical after review');

  // ---------- withdraw ----------
  const mergeId = S.review.decisions[1].decisionId;
  click($(`[data-ala-wd="${mergeId}"]`));
  ok(w.ALA.review.active(S.review).has(S.review.decisions[1].key) && /reason/i.test($('.ala-prob').textContent), 'a withdrawal without a reason is refused');
  $('#ala-wdwhy').value = 'checked the images again'; click($(`[data-ala-wd="${mergeId}"]`));
  ok(!w.ALA.review.active(S.review).has(S.review.decisions[1].key) && B.longit === B.longitMachine, 'withdrawing the merge returns to the software analysis');
  const acts = S.review.audit.map((e) => e.action);
  ok(acts.filter((a) => a === 'decide').length === 2 && acts.includes('withdraw') && acts.includes('reviewer-set'), 'the audit trail has the initials, both decisions and the withdrawal [' + acts.join(',') + ']');
  ok(S.review.audit.filter((e) => e.action === 'decide').every((e) => 'machineValue' in e && e.value != null && e.reason && e.at && e.reviewer === 'ST'), 'each audit entry keeps the software value, the reviewed value, the reason, the time and the initials');
  ok(/Audit trail/.test(main()) && $$('.rt-card').pop().querySelectorAll('tr').length === S.review.audit.length + 1, 'the audit trail is shown in full');

  // ---------- save and load a review session ----------
  click($('[data-ala=rv-save]')); for (let i = 0; i < 40 && !saved.length; i++) await wait(25);
  const f = saved[saved.length - 1];
  const text = f ? new w.TextDecoder().decode(f.data) : '';
  const J = text ? JSON.parse(text) : {};
  ok(!!f && /IDENTIFIABLE/.test(f.filename) && /\.json$/.test(f.filename) && /^IDENTIFIABLE/.test(J.label), 'the session file is saved as .json with IDENTIFIABLE in its name and label [' + (f && f.filename) + ']');
  ok(J.decisions.length === 2 && J.audit.length === S.review.audit.length && !B.reports.some((r) => r.text && r.text.length > 30 && text.includes(r.text.slice(0, 30))), 'the file holds the decisions and the full audit trail, and no report text');
  ok(!w.ALA.review.unsaved(S.review), 'after saving nothing is unsaved');
  // a new decision makes the session unsaved, and loading is then refused
  change($('#ala-rvan'), key); change($('#ala-rvitem'), 'an|growth'); change($('#ala-rvval'), 'rejected'); $('#ala-rvwhy').value = 'no growth on images';
  click($('[data-ala=rv-decide]'));
  ok(w.ALA.review.unsaved(S.review) && /not saved yet/.test(main()), 'a new decision shows as not saved');
  const inp = () => $('#ala-rvfile');
  const loadFile = async (t) => { const el = inp(); Object.defineProperty(el, 'files', { value: [{ name: 'x.json', text: async () => t }], configurable: true }); el.dispatchEvent(new w.Event('change', { bubbles: true })); await wait(80); };
  const nDec = S.review.decisions.length;
  await loadFile(text);
  ok(S.review.decisions.length === nDec && /not saved yet/.test($('.ala-prob').textContent), 'loading a session is refused while decisions are unsaved');
  // clear all asks twice when decisions are unsaved
  click($('[data-ala-step=files]')); click($('[data-ala=clear]'));
  ok(S.sources.length > 0 && /Press Clear all again/.test(main()), 'Clear all warns first when review decisions are unsaved');
  click($('[data-ala=clear]'));
  ok(!S.sources.length && !S.review.decisions.length, 'a second Clear all drops the data and the review');
  // load the saved session onto the same made-up data
  click($('[data-ala=sample-findings]')); click($('[data-ala=build]')); click($('[data-ala-step=review]'));
  await loadFile(text);
  ok(S.review.decisions.length === 2 && S.review.reviewer === '' && /Type your initials again/.test(main()), 'the saved session loads; initials must be typed again');
  ok(w.ALA.review.active(S.review).size === 1 && S.built.longit === S.built.longitMachine, 'the withdrawn merge stays withdrawn; the rejection is in force');
  click($('[data-ala-step=dash]'));
  ok(w.ALA.stats.dashboard(S.built, S.review).reviewed.aneurysms === D0.machine.aneurysms - 1, 'the dashboard after loading shows the rejection again');
  click($('[data-ala-step=review]'));
  await loadFile('{"format":"something else"}');
  ok(/not an ALA review session file/.test($('.ala-prob').textContent), 'a file of another kind is refused with a reason');

  // ---------- nothing kept in the browser, nothing unsafe on the page ----------
  ok(JSON.stringify(Object.keys(w.localStorage)) === storeBefore && JSON.stringify(Object.keys(w.sessionStorage)) === sessBefore && d.cookie === cookieBefore, 'review writes nothing to localStorage, sessionStorage or cookies');
  for (const st of ['dash', 'tl', 'review']) { click($(`[data-ala-step=${st}]`)); ok(!/undefined|NaN|\[object Object\]/.test(main()), `no "undefined", "NaN" or "[object Object]" on step ${st}`); }
  ok(!$('#rt-main img') && !$('#rt-main script'), 'no HTML from report text runs');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, 400);
