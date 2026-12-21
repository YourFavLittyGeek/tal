// Tool 21 REDCap builder repro checks. Made-up variables only. Run: node 21-redcap-builder-repro.js <path to source/app>
const path = require('path'); const D = path.resolve(process.argv[2] || '.');
const RT = require(path.join(D, 'core.js')); require(path.join(D, 'tools-a.js')); require(path.join(D, 'tools-b.js')); require(path.join(D, 'fixtures/sample2.js'));
const T = (cols, rows) => ({ cols, rows });
const show = (o, names) => o.table.rows.filter((r) => !names || names.includes(r[0])).map((r) => `${r[0]}: ${r[3]}${r[7] ? ' [' + r[7] + (r[8] !== '' ? ' ' + r[8] + '-' + r[9] : '') + ']' : ''}${r[5] ? ' {' + r[5] + '}' : ''}${r[10] ? ' identifier' : ''}`).join(' | ');
const R = {};
{ const S = RT.sampleWorkspace().tables; const o = RT.runTool(RT.byId.redcap, { main: S.Cohort }, { mode: 'data' }, {}); R.sample = o.report[0].items.map((x) => x.join(' ')).join(', ') + '\n   ' + show(o).slice(0, 900); R.header = o.table.cols.length + ' columns: ' + o.table.cols.join(' ; '); }
// 1 list mode: original codes are renumbered from 1 in list order
{ const t = T(['Variable', 'Label', 'Type', 'Choices'], [['smoker', 'Current smoker', 'radio', '0=No|1=Yes'], ['mrs', 'mRS at 90 days', 'radio', '0=No symptoms|1=No significant disability|6=Dead'], ['sex', 'Sex', 'radio', '1=Male|2=Female']]);
  R.listCodes = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'list' }, {})) + '   (smoker 0/1 and mRS 0/1/6 become 1/2/3)'; }
// 2 list mode: checkbox (tick all that apply) becomes a single-choice radio field
{ const t = T(['Variable', 'Label', 'Type', 'Choices'], [['symptoms', 'Symptoms (tick all)', 'checkbox', '1=Headache|2=Weakness|3=Aphasia'], ['site', 'Site', 'dropdown', '1=A|2=B']]);
  R.checkbox = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'list' }, {})); }
// 3 data mode: number limits are set to the sample's own minimum and maximum
{ const t = T(['Age', 'SBP'], [[45, 120], [88, 165], [60, 140], [71, 130]]); R.minMax = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {}), ['age', 'sbp']) + '   (a later patient aged 30 gets a REDCap range warning)'; }
// 4 data mode: US-style dates are not recognised as dates
{ const t = T(['Visit date', 'Scan date'], [['05/01/2024', '2024-05-01'], ['06/12/2024', '2024-06-12'], ['07/03/2024', '2024-07-03'], ['08/09/2024', '2024-08-09'], ['09/10/2024', '2024-09-10']]); R.usDates = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {})); }
// 5 data mode: categories coded in alphabetical order, so an ordered scale loses its order
{ const t = T(['Pain level'], Array.from({ length: 30 }, (_, i) => [['Low', 'Medium', 'High'][i % 3]])); R.alphaOrder = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {}), ['pain_level']); }
// 6 data mode: an ID column with leading zeros is typed as an integer field
{ const t = T(['MRN', 'Study ID'], [['00123', '001'], ['04567', '002'], ['00089', '003']]); R.idInteger = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {})); }
// 7 identifier marking: names, birth dates and ZIP marked; admission dates and city not
{ const t = T(['First Name', 'Birth Date', 'ZIP', 'City', 'Admission date', 'Age'], [['A', '1950-01-01', '55901', 'Rochester', '2024-01-02', 74], ['B', '1960-02-02', '55902', 'Austin', '2024-02-03', 64]]); R.identifiers = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {})); }
console.log('=== RESULTS'); for (const [k, v] of Object.entries(R)) console.log(k + ':\n   ' + v);
const R2 = {};
// 8 list mode: REDCap's own choice format "0, No | 1, Yes" is split on commas too
{ const t = T(['Variable', 'Label', 'Type', 'Choices'], [['smoker', 'Current smoker', 'radio', '0, No | 1, Yes'], ['aura', 'Migraine type', 'radio', '1=Without aura|2=With aura, prolonged']]);
  R2.redcapFormat = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'list' }, {})); }
// 9 data mode: a level with a comma or bar is changed, and two levels can become the same text
{ const t = T(['Outcome'], Array.from({ length: 20 }, (_, i) => [['Home, independent', 'Home independent', 'Rehab|SNF', 'Died'][i % 4]])); R2.commaLevels = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {})); }
// 10 field names: long names that share a 26-character start, and a column named Record ID
{ const t = T(['Hemoglobin A1c at baseline visit', 'Hemoglobin A1c at baseline visit 2', 'Record ID', '3 month mRS', 'Drug name'], [[6.1, 6.0, 1, 2, 'aspirin'], [7.2, 7.1, 2, 3, 'warfarin']]);
  const o = RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {}); R2.names = o.extras[0].table.rows.map((r) => r[0] + ' -> ' + r[1]).join(' | ') + '   identifiers: ' + o.table.rows.filter((r) => r[10] === 'y').map((r) => r[0]).join(','); }
// 11 CSV file: column count and quoting of a label with a comma and a quote mark
{ const t = T(['Pain, "worst" today'], [[1], [5], [9]]); const o = RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {}); const csv = o.report.find((x) => x.type === 'files').files[0].data; R2.csv = JSON.stringify(csv.split(/\r?\n/)[2]); }
// 12 data mode with Y/N column: becomes REDCap yesno (stored as 1/0), so data to import must be recoded
{ const t = T(['On statin'], [['Y'], ['N'], ['Y'], ['N']]); R2.yn = show(RT.runTool(RT.byId.redcap, { main: t }, { mode: 'data' }, {})); }
// 13 speed: 300 columns x 20,000 rows
{ const cols = Array.from({ length: 300 }, (_, j) => 'v' + j); const rows = Array.from({ length: 20000 }, (_, i) => cols.map((_, j) => j % 3 ? (i * j) % 97 : ['a', 'b', 'c'][i % 3])); const t0 = Date.now(); RT.runTool(RT.byId.redcap, { main: T(cols, rows) }, { mode: 'data' }, {}); R2.speed = (Date.now() - t0) + ' ms'; }
console.log('=== MORE'); for (const [k, v] of Object.entries(R2)) console.log(k + ':\n   ' + v);
