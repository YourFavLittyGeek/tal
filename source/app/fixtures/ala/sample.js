/* ALA made-up example: two small workbooks with invented SYN patient numbers and invented report text.
   Nothing here comes from a real patient. It shows each import check once: a patient with several exams,
   an exact duplicate across the two files, a same-day pair, a missing MRN, a missing and an unreadable date,
   MRNs that differ only in leading zeros, blank report text, a non-angiographic modality, and a date column
   whose day/month order has to be asked. findingsBooks() (Phase 2) holds made-up reports that show how aneurysm
   findings, sizes and stated changes are read, including cases the reader leaves unresolved on purpose. treatmentBooks() (Phase 4) holds made-up treatment
   and follow-up reports and a small made-up procedures table, including a planned procedure that is not used. */
(function (root) {
  'use strict';
  const ALA = root.ALA = root.ALA || {};
  const S = 'SYNTHETIC EXAMPLE, NOT A REAL REPORT. ';
  const A = [
    ['MRN', 'Exam Date', 'Modality', 'Report'],
    ['SYN0001', '2019-03-02', 'CTA Head and Neck', S + 'CT angiography of the head and neck. A small aneurysm is described at the right MCA bifurcation.'],
    ['SYN0001', '2020-04-12', 'MRA Head', S + 'MR angiography of the head. The right MCA bifurcation aneurysm is again seen.'],
    ['SYN0001', '2021-09-20', '', S + 'Diagnostic cerebral angiogram. Digital subtraction images of both carotid and vertebral systems.'],
    ['SYN0002', '2022-06-01', 'CTA Head', S + 'CT angiography of the head. Findings described for illustration only; this text is invented for testing the import step of the tool.'],
    ['SYN0002', '2022-06-01', 'MRA Head', S + 'MR angiography of the head performed the same day. Invented text.'],
    ['', '2022-01-05', 'CTA Head', S + 'CT angiography with no MRN recorded on this row.'],
    ['SYN0003', '', 'MRA Head', S + 'MR angiography with no exam date recorded on this row.'],
    ['SYN0003', 'not recorded', 'MRA Head', S + 'MR angiography whose date cell holds words, not a date.'],
    ['00042', '2021-02-02', 'CTA Head', S + 'CT angiography for patient number typed with leading zeros.'],
    [42, '2022-02-02', 'CTA Head', S + 'CT angiography for the same number stored as a plain number.'],
    ['SYN0004', '2023-05-05', 'MRA Head', ''],
    ['SYN0005', '2024-01-10', 'CT Head without contrast', S + 'Non-contrast CT of the head.'],
  ];
  const B = [
    ['Patient ID', 'Date of Study', 'Narrative'],
    ['SYN0001', '05/02/2023', S + 'MRA head, time-of-flight technique. Follow-up imaging.'],
    ['SYN0006', '07/08/2021', S + 'CTA head. Compared with the prior MRA of the head.'],
    ['SYN0006', '11/10/2022', S + 'Follow-up vascular imaging; the technique is not named in this invented text.'],
    ['SYN0002', '01/06/2022', S + 'CT angiography of the head. Findings described for illustration only; this text is invented for testing the import step of the tool.'],
  ];
  // Phase 2: made-up report text for reading aneurysm findings. Invented SYN numbers and invented wording only.
  const F = [
    ['MRN', 'Exam Date', 'Modality', 'Report'],
    ['SYN1001', '2018-02-10', 'CTA Head', S + 'Findings: There is a 4 x 3 mm saccular aneurysm arising from the right MCA bifurcation. No hemorrhage. The basilar artery measures 3 mm. IMPRESSION: 4 mm right MCA bifurcation aneurysm.'],
    ['SYN1001', '2019-03-15', 'CTA Head', S + 'COMPARISON: CTA head 2018. Findings: The previously identified right MCA bifurcation aneurysm now measures 5 x 4 mm (height x width), previously 4 x 3 mm. IMPRESSION: Slight interval enlargement of the right MCA aneurysm.'],
    ['SYN1001', '2019-06-01', 'Angiogram', S + 'PROCEDURE: Coil embolization of the right MCA bifurcation aneurysm. Coils measuring 4 mm and 3 mm were placed. Complete occlusion.'],
    ['SYN1001', '2020-06-20', 'MRA Head', S + 'HISTORY: Status post coiling of a right MCA aneurysm. Findings: No residual aneurysm filling following coiling. No new aneurysm.'],
    ['SYN1002', '2020-01-05', 'MRA Head', S + 'Findings: Stable 4 mm right MCA aneurysm. A 2 mm left PCOM infundibulum. Small 3 mm left ophthalmic aneurysm, unchanged.'],
    ['SYN1002', '2021-01-07', 'MRA Head', S + 'Findings: Both aneurysms are unchanged. Comparison is limited by different technique.'],
    ['SYN1003', '2021-04-04', 'CTA Head', S + 'Findings: Bilateral MCA bifurcation aneurysms measuring 3 mm. Cannot exclude a tiny aneurysm at the basilar tip.'],
    ['SYN1003', '2022-04-10', 'CTA Head', S + 'Findings: Two left MCA aneurysms measuring 3 mm and 4 mm. A subdural hematoma measures 12 mm.'],
    ['SYN1004', '2022-09-09', 'MRA Head', S + 'INDICATION: Family history of aneurysm; evaluate for aneurysm. Findings: No aneurysm. Slice thickness 0.5 mm.'],
    ['SYN1005', '2023-02-02', 'CTA Head', S + 'HISTORY: History of clipped aneurysm. Findings: Clip artifact limits evaluation. Probable 2 mm left ICA aneurysm, ophthalmic segment.'],
    ['SYN1005', '2023-08-02', 'CTA Head', S + 'Findings: The previously seen left ICA aneurysm is not visualized on the current exam. Recommend follow-up CTA in 12 months.'],
    ['SYN1006', '2024-03-03', 'MRA Head', S + 'Findings: Infundibulum versus tiny aneurysm at the right PCOM origin, 2 mm. An aneurysm is seen. It measures 0.5 cm.'],
  ];
  // Phase 4: made-up treatment and after-treatment reports, plus a small made-up procedures table.
  const T = [
    ['MRN', 'Exam Date', 'Modality', 'Report'],
    ['SYN2001', '2018-02-01', 'CTA Head', S + 'Findings: 5 mm left MCA bifurcation aneurysm.'],
    ['SYN2001', '2018-06-01', 'Cerebral angiogram', S + 'PROCEDURE: Coil embolization of the left MCA bifurcation aneurysm was performed. Small residual neck filling.'],
    ['SYN2001', '2019-06-10', 'MRA Head', S + 'Findings: Status post coiling of the left MCA aneurysm. Stable small residual neck filling.'],
    ['SYN2001', '2020-06-12', 'MRA Head', S + 'Findings: Status post coiling of the left MCA aneurysm. Stable small residual neck filling. No recanalization.'],
    ['SYN2002', '2019-03-03', 'MRA Head', S + 'HISTORY: Prior flow diverter placement for a right ICA ophthalmic aneurysm. Findings: Persistent filling of the right ICA ophthalmic aneurysm. The stent is patent.'],
    ['SYN2002', '2020-03-05', 'MRA Head', S + 'Findings: The right ICA ophthalmic aneurysm is completely occluded. No in-stent stenosis.'],
    ['SYN2003', '2017-01-10', 'CTA Head', S + 'Findings: 6 mm basilar tip aneurysm.'],
    ['SYN2003', '2018-01-15', 'MRA Head', S + 'Findings: Status post coiling of the basilar tip aneurysm. Recurrence with coil compaction and enlarging neck remnant. Recommend retreatment.'],
    ['SYN2003', '2019-02-02', 'MRA Head', S + 'Findings: Status post repeat coiling of the basilar tip aneurysm. Complete occlusion.'],
    ['SYN2004', '2021-05-05', 'MRA Head', S + 'INDICATION: Family history of aneurysm. Findings: 3 mm right PCOM aneurysm. Treatment options were discussed; coiling is planned.'],
  ];
  const P = [
    ['MRN', 'Procedure Date', 'Procedure', 'Location', 'Status'],
    ['SYN2001', '2018-06-01', 'Coil embolization', 'Left MCA bifurcation', 'Completed'],
    ['SYN2003', '2017-02-01', 'Coil embolization', 'Basilar tip', 'Completed'],
    ['SYN2003', '2018-08-01', 'Repeat coil embolization', 'Basilar tip', 'Completed'],
    ['SYN2004', '2021-07-01', 'Coil embolization', 'Right PCOM', 'Planned'],
  ];
  const book = (aoa, sheet) => ({ order: [sheet], sheets: { [sheet]: { rows: aoa.map((r) => r.slice()), offset: 0 } } });
  const api = {
    books: () => [
      { file: { name: 'SYNTHETIC-ala-example-A.xlsx', size: null }, book: book(A, 'Imaging') },
      { file: { name: 'SYNTHETIC-ala-example-B.xlsx', size: null }, book: book(B, 'Export') },
    ],
    treatmentBooks: () => [
      { file: { name: 'SYNTHETIC-ala-treatment-example.xlsx', size: null }, book: book(T, 'Reports') },
      { file: { name: 'SYNTHETIC-ala-procedures-example.xlsx', size: null }, book: book(P, 'Procedures') },
    ],
    findingsBooks: () => [{ file: { name: 'SYNTHETIC-ala-findings-example.xlsx', size: null }, book: book(F, 'Reports') }],
  };
  ALA.sample = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
