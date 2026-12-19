// ALA Phase 2 audit cases: 175 synthetic sentences from the Phase 2 independent audit, each with a HAND-WRITTEN
// expected reading. The expected answers below were written from the meaning of each sentence, not copied from the
// reader's output. Run: node t_ala_audit2.js   (exit code 1 on any failure)
//
// Notation (every list is compared exactly; a missing list means "none"):
//   s  report state (default "described")
//   L  lesions in order: "<location label>/<status>" (+ "/<kind>" when not an aneurysm)
//   K  kept sizes in order: "<mm>/<lesion>/<time>/<dimension>[/<approx word>]"; a range is written "3-4"
//   N  sizes not kept, in order: "<mm>/<status>[/<exclusion reason>]"
//   T  radiologist statements, sorted: "<kind>/<scope>/<lesion or ->"
//   F  report flags that must be present; NF report flags that must be absent
//   M  (optional) every mention in order: "<words>/<status>/<certainty>"
//   x  (optional) extra check: [description, function(reading) -> true when right]
'use strict';
const path = require('path');
const fs = require('fs');
const X = require('./extract.js'); const A = require('./anatomy.js');
const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'audit2-cases.json'), 'utf8')).cases;

// shorthand for a current size with no dimension named
const k = (mm, les, time, dim, approx) => `${mm}/${les}/${time || 'current'}/${dim || 'unspecified'}${approx ? '/' + approx : ''}`;
const RM = ['right MCA/present']; const NFL = ['size_not_linked'];

const E = {
  // ---- several aneurysms in one report
  L1: { L: ['right MCA/present', 'left ICA/present'], K: [k(4, 'L1'), k(2, 'L2')] },
  L2: { L: ['right MCA/present', 'left ICA/present'], K: [k(4, 'L1'), k(2, 'L2')], NF: ['count_unclear'] },
  L3: { L: ['Basilar tip/present', 'right MCA/present'], K: [k(5, 'L1'), k(3, 'L2')], T: ['stable or unchanged/one/L2'], NF: NFL },
  L4: { L: ['left ICA (PCOM segment)/present', 'right MCA/present'], K: [k(6, 'L2')] },
  L5: { L: ['right MCA/present', 'left MCA/present'], K: [k(4, 'L1')] },
  L6: { L: ['ACOM/present', 'right ICA (ophthalmic segment)/present'], K: [k('7x5', 'L1', 0, '2D unlabelled'), k(2, 'L2')] },
  L7: { L: ['right MCA/present', 'left ICA terminus/present'], K: [k(3, 'L1'), k(5, 'L2')], NF: ['location_unknown', 'size_not_linked'] },
  L8: { L: ['ACOM/present', 'right MCA/present'], K: [k(6, 'L1'), k(2, 'L2')] },
  L9: { L: ['location not stated/present', 'Basilar tip/present'], K: [k(8, 'L2')], F: ['count_unclear'] },
  L10: { L: ['right ICA/present', 'left ICA/present'], K: [k(4, 'L1'), k(4, 'L2')] },
  // ---- neck versus sac, dimension type
  N1: { L: ['right ICA (PCOM segment)/present'], K: [k(5, 'L1'), k(3, 'L1', 0, 'neck')] },
  N2: { L: ['ACOM/present'], K: [k(2, 'L1', 0, 'neck'), k(4, 'L1', 0, 'dome')] },
  N3: { L: ['Basilar tip/present'], K: [k('6x4x5', 'L1', 0, 'labelled[depth,width,length]')] },
  N4: { L: RM, K: [k(4, 'L1', 0, 'max')] },
  N5: { L: ['left ICA/present'], K: [k(6, 'L1')] },
  N6: { L: RM, K: [k(3, 'L1', 0, 'neck')] },
  N7: { L: ['left ICA/present'], K: [k(5, 'L1')] },
  N8: { L: RM, K: [k(4, 'L1', 0, 'height'), k(3, 'L1', 0, 'width'), k(2, 'L1', 0, 'neck')] },
  N9: { L: RM, K: [k(3, 'L1', 0, 'neck'), k(5, 'L1', 0, 'dome')] },
  // ---- numbers that are not aneurysm sizes
  U1: { L: RM, N: ['2.5/excluded/VESSEL'], NF: NFL },
  U2: { L: ['left ICA/present'], K: [k(3, 'L1')], N: ['20/excluded/MASS'] },
  U3: { L: RM, K: [k(4, 'L1')], N: ['12/excluded/SHIFT', '5/excluded/SHIFT'], NF: NFL },
  U4: { L: RM, K: [k(4, 'L1')], N: ['6/excluded/INFARCT'], NF: NFL },
  U5: { L: RM, K: [k(4, 'L1')], N: ['8/excluded/CYST'], NF: NFL },
  U6: { L: RM, K: [k(4, 'L1')], N: ['3/excluded/MASS'], NF: NFL },
  U7: { L: RM, K: [k(4, 'L1')], N: ['5/excluded/MASS'], NF: NFL },
  U8: { L: RM, K: [k(4, 'L1')], N: ['12/excluded/MASS'], NF: NFL },
  U9: { L: RM, K: [k(4, 'L1')], N: ['1.5/excluded/STENOSIS'], NF: NFL },
  U10: { L: RM, K: [k(4, 'L1')], N: ['2/excluded/VESSEL'], NF: NFL },
  U11: { L: RM, K: [k(4, 'L1')], N: ['4.5x20/excluded/DEVICE'], NF: NFL },
  U12: { L: RM, K: [k(4, 'L1')], N: ['3/excluded/MALFORMATION'], NF: NFL },
  U13: { L: RM, K: [k(4, 'L1')], N: ['7/excluded/PARENCHYMA'], NF: NFL },
  U14: { L: RM, K: [k(4, 'L1')], N: ['2/excluded/MASS'], NF: NFL },
  U15: { L: RM, N: ['3/excluded/PARENCHYMA'], NF: NFL },
  // ---- a sentence with no aneurysm word in a one-aneurysm report
  O1: { L: RM, N: ['3/excluded/VESSEL'] },
  O2: { L: RM, N: ['1.5/excluded/VESSEL'] },
  O3: { L: RM, N: ['3/excluded/VESSEL'] },
  O4: { L: RM, K: [k(4, 'L1', 0, 'max')] },
  O5: { L: RM, K: [k(5, 'L1', 0, 'height')] },
  O6: { L: RM, N: ['2.5/excluded/VESSEL'] },
  O7: { L: RM, N: ['3/excluded/HEMORRHAGE'] },
  // ---- absent, doubt, history, family, recommendation
  C1: { s: 'negatedOnly' },
  // C2 revised during the fixes (Dec 17): an explicit "No aneurysm is identified" is the report-level reading; the
  // infundibulum is still listed as its own finding (not counted). First written as infundibulumOnly.
  C2: { s: 'negatedOnly', L: ['right MCA/present/infundibulum'], K: [k(3, 'L1')] },
  // C3 revised during the fixes (Dec 17): "was previously reported" is a written "previously described" statement,
  // read the same way as G20. First written with no statement.
  C3: { s: 'postTreatment', L: ['right MCA/not-seen-now'], K: [k(4, 'L1', 'prior')], T: ['again seen / previously described/one/L1'] },
  C4: { s: 'negatedOnly' },
  C5: { s: 'uncertainOnly', L: ['right MCA bifurcation/uncertain'] },
  C6: { s: 'uncertainOnly', L: ['left ICA (PCOM segment)/uncertain', 'left ICA (PCOM segment)/uncertain/infundibulum'], K: [k(2, 'L1')] },
  C7: { s: 'uncertainOnly', L: ['right ICA (ophthalmic segment)/uncertain'] },
  C8: { s: 'negatedOnly' },
  C9: { L: RM, K: [k(3, 'L1')], NF: ['count_unclear'] },
  C10: { s: 'otherOnly', L: ['right MCA/recommendation'] },
  C11: { s: 'otherOnly' },
  C12: { s: 'otherOnly' },
  C13: { L: RM, K: [k(4, 'L1')], T: ['stable or unchanged/one/L1'] },
  C14: { s: 'negatedOnly' },
  C15: { s: 'negatedOnly', N: ['2/context'] },
  C16: { L: ['left MCA/historical', 'right MCA/present'], K: [k(3, 'L2')], T: ['new/one/L2'] },
  C17: { L: ['Basilar tip/post-treatment', 'right ICA (PCOM segment)/present'], K: [k(2, 'L1', 0, 'neck'), k(4, 'L2')] },
  C18: { s: 'postTreatment', L: ['right MCA/post-treatment'] },
  C19: { s: 'negatedOnly' },
  C20: { L: RM, K: [k(4, 'L1')], T: ['stable or unchanged/one/L1'] },
  C21: { s: 'uncertainOnly', L: ['right MCA/uncertain'] },
  C22: { s: 'uncertainOnly', L: ['location not stated/uncertain'] },
  C23: { s: 'postTreatment', L: ['location not stated/post-treatment'], K: [k(1, 'L1', 0, 'neck')] },
  C24: { s: 'uncertainOnly', L: ['right ICA (PCOM segment)/uncertain'], K: [k(2, 'L1')] },
  C25: { L: RM, K: [k(3, 'L1')] },
  // ---- current versus prior sizes, units, ranges
  P1: { L: RM, K: [k(5, 'L1'), k(4, 'L1', 'prior')] },
  P2: { L: RM, K: [k(5, 'L1'), k(4, 'L1', 'prior')] },
  P3: { L: RM, K: [k(4, 'L1', 'prior'), k(5, 'L1')], T: ['enlarged/one/L1'] },
  P4: { L: RM, K: [k(4, 'L1', 'prior'), k(5, 'L1')] },
  P5: { L: RM, K: [k(5, 'L1'), k(4, 'L1', 'prior')] },
  P6: { L: RM, K: [k(5, 'L1'), k(4, 'L1', 'prior')] },
  P7: { L: RM, K: [k(4, 'L1', 'prior'), k(5, 'L1')] },
  P8: { L: RM, K: [k(5, 'L1'), k(5, 'L1', 'prior')], T: ['stable or unchanged/one/L1'] },
  P9: { s: 'postTreatment', L: ['right MCA/not-seen-now'], K: [k(4, 'L1', 'prior')] },
  P10: { L: RM, K: [k('3-4', 'L1')] },
  P11: { L: RM, K: [k('4-5', 'L1', 0, 0, 'approximately')] },
  P12: { L: RM, K: [k(4, 'L1')] },
  P13: { L: RM, F: ['measurement_unavailable'] },
  P14: { L: RM, K: [k(4, 'L1')] },
  P15: { L: RM, K: [k(4, 'L1')] },
  P16: { L: RM, K: [k(40, 'L1')] },
  P17: { L: RM, K: [k(40, 'L1')] },
  P18: { L: RM, K: [k('4x3.5', 'L1', 0, '2D unlabelled')] },
  P19: { L: RM, K: [k('4x3', 'L1', 0, '2D unlabelled')] },
  P20: { L: RM, K: [k('4x3', 'L1', 0, '2D unlabelled')] },
  P21: { L: RM, K: [k(3, 'L1', 0, 0, '<')] },
  P22: { L: RM, K: [k(3, 'L1', 0, 0, 'sub')] },
  P23: { L: RM, K: [k('2-3', 'L1')] },
  P24: { L: RM, K: [k(5, 'L1', 0, 0, 'up to')] },
  // ---- both sides
  B1: { L: ['right MCA bifurcation/present', 'left MCA bifurcation/present'], K: [k(4, 'L1'), k(3, 'L2')] },
  B2: { L: ['right ICA (PCOM segment)/present', 'left ICA (PCOM segment)/present'], N: ['3/unlinked'] },
  B3: { L: ['right ICA/present', 'left ICA/present'], K: [k(5, 'L1'), k(2, 'L2')] },
  B4: { L: ['right ICA cavernous/present', 'left ICA cavernous/present'], K: [k(8, 'L1')] },
  B5: { L: ['right MCA bifurcation/present', 'left MCA bifurcation/present'] },
  B6: { L: ['right MCA/present', 'left MCA/present'], N: ['4/unlinked', '3/unlinked'] },
  B7: { L: ['right MCA/present', 'left MCA/present'] },
  // ---- radiologist statements
  S1: { L: RM, T: ['enlarged/one/L1'] },
  S2: { L: RM, T: ['enlarged/one/L1'] },
  S3: { L: RM, T: ['enlarged/one/L1'] },
  S4: { L: RM, T: ['decreased/one/L1'] },
  S5: { L: ['right MCA/present', 'left ICA/present'], T: ['enlarged/one/L2', 'stable or unchanged/one/L1'] },
  S6: { s: 'none' },
  S7: { L: RM, K: [k(4, 'L1')] },
  S8: { L: RM, K: [k(4, 'L1')], T: ['hard to compare/report/-'] },
  S9: { L: ['right MCA/present', 'left ICA/present'], T: ['new/one/L2', 'stable or unchanged/one/L1'] },
  S10: { L: RM, T: ['no enlargement stated/one/L1'] },
  S11: { L: ['left ICA/present', 'right MCA/present'], K: [k(5, 'L2'), k(4, 'L2', 'prior')], T: ['stable or unchanged/one/L1'] },
  S12: { L: RM, K: [k(4, 'L1')] },
  S13: { L: RM, T: ['enlarged/one/L1', 'stable or unchanged/one/L1'] },
  // ---- aneurysm words about something outside the brain vessels, and look-alike words
  W1: { s: 'negatedOnly', N: ['45/excluded/EXTRACRANIAL'] },
  W2: { s: 'none', N: ['20/excluded/CYST'] },
  W3: { s: 'otherOnly' },
  W4: { L: ['right ICA cervical/present'], K: [k(6, 'L1')] },
  W5: { s: 'none', N: ['46/excluded/EXTRACRANIAL'] },
  W6: { L: RM, K: [k(3, 'L1')] },
  W7: { s: 'postTreatment', L: ['location not stated/historical'] },
  W8: { s: 'none' },
  W9: { L: ['Basilar/present'], K: [k(7, 'L1')] },
  W10: { L: ['left Vertebral/present'], K: [k(5, 'L1')] },
  W11: { L: ['right Vertebral/present'], K: [k(6, 'L1')] },
  W12: { L: ['ICA supraclinoid, side not stated/present'] },
  W13: { L: ['left MCA/present'], K: [k(2, 'L1')] },
  // ---- anatomy
  A1: { L: ['right ICA (PCOM segment)/present'], K: [k(4, 'L1')] },
  A2: { L: ['left ACA A1/present'], K: [k(3, 'L1')] },
  A3: { L: ['ACA (pericallosal), side not stated/present'], K: [k(3, 'L1')] },
  A4: { L: ['right SCA origin/present'], K: [k(2, 'L1')] },
  A5: { L: ['left PICA/present'], K: [k(3, 'L1')] },
  A6: { L: ['left ICA paraclinoid/present'], K: [k(4, 'L1')] },
  A7: { L: ['right MCA M2/present'], K: [k(2, 'L1')] },
  A8: { L: ['Basilar tip/present'], K: [k(6, 'L1')] },
  A9: { L: ['right ICA (superior hypophyseal segment)/present'], K: [k(3, 'L1')] },
  A10: { L: ['left ICA (AChA segment)/present'], K: [k(2, 'L1')] },
  A11: { L: ['left MCA/present'], K: [k(4, 'L1')] },
  A12: { L: RM, K: [k(4, 'L1')] },
  A13: { L: ['left ICA terminus/present'], K: [k(3, 'L1')] },
  A14: { L: ['right ICA (PCOM segment)/present'], K: [k(4, 'L1')], T: ['again seen / previously described/one/L1'] },
  A15: { L: ['left MCA/present'], K: [k(3, 'L1')] },
  A16: { L: ['MCA, side not stated/present'], K: [k(3, 'L1')] },
  A17: { L: ['left ICA (PCOM segment)/present'], K: [k(3, 'L1')] },
  // ---- sections and how far a "no" reaches
  G1: { L: RM, K: [k(3, 'L1')], F: ['absent_and_present'] },
  G2: { L: RM, K: [k(4, 'L1')], F: ['absent_and_present'] },
  G3: { L: RM, K: [k(4, 'L1')], NF: ['absent_and_present'] },
  G4: { L: RM, K: [k(4, 'L1')] },
  G5: { L: RM, K: [k(4, 'L1')] },
  G6: { L: RM, K: [k(4, 'L1')], NF: ['absent_and_present'] },
  G7: { s: 'negatedOnly' },
  G8: { L: RM, K: [k(4, 'L1')], T: ['again seen / previously described/one/L1', 'no new aneurysm/report/-', 'stable or unchanged/one/L1'], NF: ['absent_and_present'] },
  G9: { L: ['right ICA (PCOM segment)/present'], K: [k(2, 'L1')], NF: ['absent_and_present'] },
  G10: { s: 'negatedOnly' },
  G11: { s: 'negatedOnly' },
  G12: { s: 'negatedOnly' },
  G13: { L: RM, K: [k(4, 'L1')] },
  G14: { s: 'negatedOnly' },
  G15: { L: ['left ICA (PCOM segment)/present'], K: [k(3, 'L1')] },
  G16: { s: 'otherOnly' },
  G17: { L: RM, K: [k(4, 'L1')] },
  G18: { L: RM, K: [k(4, 'L1')] },
  G19: { s: 'negatedOnly', M: ['aneurysm/negated/qualified'] },
  G20: { s: 'postTreatment', L: ['right MCA/not-seen-now'], T: ['again seen / previously described/one/L1', 'not seen now/one/L1'] },
  G21: { L: RM, T: ['again seen / previously described/one/L1'] },
  G22: { L: RM, K: [k(3, 'L1')], T: ['new/one/L1'], NF: ['absent_and_present'] },
  // ---- number formats
  Q1: { L: RM, K: [k(4.5, 'L1')], x: ['the decimal comma is flagged', (r) => r.measurements[0].flags.includes('decimal_comma')] },
  Q2: { L: RM },
  Q3: { L: RM },
  Q4: { L: RM, K: [k(4, 'L1')] },
  Q5: { L: RM, K: [k(4, 'L1')] },
  Q6: { L: RM, K: [k('4x3', 'L1', 0, '2D unlabelled')] },
  Q7: { L: RM, K: [k('4x3x2', 'L1', 0, '3D unlabelled')] },
  Q8: { L: RM, K: [k('3.5x2.1', 'L1', 0, '2D unlabelled'), k('3x2', 'L1', 'prior', '2D unlabelled')] },
  Q9: { L: RM, K: [k(4, 'L1')] },
  Q10: { L: RM, K: [k(4, 'L1')], N: ['1.5/excluded/TECHNIQUE'] },
  Q11: { L: RM, K: [k(4, 'L1')] },
  Q12: { L: RM, K: [k('4x3', 'L1', 0, 'labelled[height,width]'), k(2, 'L1', 0, 'neck')] },
  Q13: { L: RM, K: [k('4x3', 'L1', 0, 'labelled[width,height]')] },
};

const mmOf = (m) => (m.range ? `${m.range.fromMm}-${m.range.toMm}` : (m.valuesMm || []).join('x'));
function reading(x) {
  return {
    s: x.state,
    L: x.lesions.map((l) => `${A.label(l.location)}/${l.status}${l.kind !== 'aneurysm' ? '/' + l.kind : ''}`),
    K: x.measurements.filter((m) => m.status === 'kept').map((m) => `${mmOf(m)}/${m.lesionId}/${m.time}/${m.dimType}${m.dims ? '[' + m.dims.join(',') + ']' : ''}${m.approx ? '/' + m.approx : ''}`),
    N: x.measurements.filter((m) => m.status !== 'kept').map((m) => `${mmOf(m)}/${m.status}${m.status === 'excluded' ? '/' + m.excludeRule.replace('MS-EX-', '') : ''}`),
    T: x.statements.map((t) => `${t.kind}/${t.scope}/${t.lesionId || '-'}`).sort(),
    M: x.mentions.map((m) => `${m.raw.toLowerCase()}/${m.status}/${m.certainty}`),
  };
}

let pass = 0, fail = 0; const fails = [];
const ids = new Set(CASES.map((c) => c.id));
for (const id of Object.keys(E)) if (!ids.has(id)) { fail++; fails.push(`${id}: expectation has no case`); }
for (const c of CASES) {
  const e = E[c.id];
  if (!e) { fail++; fails.push(`${c.id}: no hand-written expectation`); continue; }
  let x; try { x = X.report({ reportId: 'R', text: c.text }); } catch (err) { fail++; fails.push(`${c.id}: threw ${err.message}`); continue; }
  const r = reading(x); const bad = [];
  const want = { s: e.s || 'described', L: e.L || [], K: e.K || [], N: e.N || [], T: (e.T || []).slice().sort() };
  for (const f of ['s', 'L', 'K', 'N', 'T']) if (JSON.stringify(r[f]) !== JSON.stringify(want[f])) bad.push(`${f}: want ${JSON.stringify(want[f])} got ${JSON.stringify(r[f])}`);
  if (e.M && JSON.stringify(r.M) !== JSON.stringify(e.M)) bad.push(`M: want ${JSON.stringify(e.M)} got ${JSON.stringify(r.M)}`);
  for (const f of e.F || []) if (!x.flags.includes(f)) bad.push(`flag ${f} missing (flags ${x.flags.join(',')})`);
  for (const f of e.NF || []) if (x.flags.includes(f)) bad.push(`flag ${f} should be absent`);
  if (e.x && !e.x[1](x)) bad.push(`check failed: ${e.x[0]}`);
  if (bad.length) { fail++; fails.push(`${c.id} ${JSON.stringify(c.text)}\n    ${bad.join('\n    ')}`); } else pass++;
}
for (const f of fails) console.log('FAIL ' + f);
console.log(`t_ala_audit2: ${pass} passed, ${fail} failed (of ${CASES.length} audit cases, hand-written expectations)`);
process.exit(fail ? 1 : 0);
