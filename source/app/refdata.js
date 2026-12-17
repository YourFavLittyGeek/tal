/* Built-in reference lists. They are small starter lists, not complete references: check them against
   your own source before publication. Users can add their own entries in each tool. */
(function (root) {
  // generic | class | group | brand names and abbreviations
  const DRUGS = `apixaban|DOAC|Anticoagulant|Eliquis
rivaroxaban|DOAC|Anticoagulant|Xarelto
dabigatran|DOAC|Anticoagulant|Pradaxa
edoxaban|DOAC|Anticoagulant|Savaysa,Lixiana
warfarin|Vitamin K antagonist|Anticoagulant|Coumadin,Jantoven
heparin|Heparin|Anticoagulant|UFH
enoxaparin|Low molecular weight heparin|Anticoagulant|Lovenox,Clexane
dalteparin|Low molecular weight heparin|Anticoagulant|Fragmin
fondaparinux|Factor Xa inhibitor (injectable)|Anticoagulant|Arixtra
argatroban|Direct thrombin inhibitor (IV)|Anticoagulant|
bivalirudin|Direct thrombin inhibitor (IV)|Anticoagulant|Angiomax
aspirin|Antiplatelet (COX inhibitor)|Antiplatelet|ASA,acetylsalicylic acid,Ecotrin,Bayer
clopidogrel|P2Y12 inhibitor|Antiplatelet|Plavix
prasugrel|P2Y12 inhibitor|Antiplatelet|Effient
ticagrelor|P2Y12 inhibitor|Antiplatelet|Brilinta
dipyridamole|Antiplatelet (other)|Antiplatelet|Persantine,Aggrenox
cilostazol|Antiplatelet (other)|Antiplatelet|Pletal
atorvastatin|Statin|Lipid lowering|Lipitor
rosuvastatin|Statin|Lipid lowering|Crestor
simvastatin|Statin|Lipid lowering|Zocor
pravastatin|Statin|Lipid lowering|Pravachol
lovastatin|Statin|Lipid lowering|Mevacor,Altoprev
pitavastatin|Statin|Lipid lowering|Livalo,Zypitamag
fluvastatin|Statin|Lipid lowering|Lescol
ezetimibe|Cholesterol absorption inhibitor|Lipid lowering|Zetia
evolocumab|PCSK9 inhibitor|Lipid lowering|Repatha
alirocumab|PCSK9 inhibitor|Lipid lowering|Praluent
lisinopril|ACE inhibitor|Antihypertensive|Zestril,Prinivil
enalapril|ACE inhibitor|Antihypertensive|Vasotec
ramipril|ACE inhibitor|Antihypertensive|Altace
benazepril|ACE inhibitor|Antihypertensive|Lotensin
captopril|ACE inhibitor|Antihypertensive|Capoten
perindopril|ACE inhibitor|Antihypertensive|Aceon,Coversyl
losartan|Angiotensin receptor blocker|Antihypertensive|Cozaar
valsartan|Angiotensin receptor blocker|Antihypertensive|Diovan
irbesartan|Angiotensin receptor blocker|Antihypertensive|Avapro
olmesartan|Angiotensin receptor blocker|Antihypertensive|Benicar
telmisartan|Angiotensin receptor blocker|Antihypertensive|Micardis
candesartan|Angiotensin receptor blocker|Antihypertensive|Atacand
sacubitril/valsartan|Angiotensin receptor-neprilysin inhibitor|Antihypertensive|Entresto
amlodipine|Calcium channel blocker (dihydropyridine)|Antihypertensive|Norvasc
nifedipine|Calcium channel blocker (dihydropyridine)|Antihypertensive|Procardia,Adalat
nicardipine|Calcium channel blocker (dihydropyridine)|Antihypertensive|Cardene
clevidipine|Calcium channel blocker (dihydropyridine)|Antihypertensive|Cleviprex
nimodipine|Calcium channel blocker (dihydropyridine)|Neurovascular|Nymalize,Nimotop
diltiazem|Calcium channel blocker (non-dihydropyridine)|Antihypertensive|Cardizem,Tiazac
verapamil|Calcium channel blocker (non-dihydropyridine)|Antihypertensive|Calan,Isoptin
metoprolol|Beta blocker|Antihypertensive|Lopressor,Toprol,Toprol XL
atenolol|Beta blocker|Antihypertensive|Tenormin
carvedilol|Beta blocker|Antihypertensive|Coreg
propranolol|Beta blocker|Antihypertensive|Inderal
labetalol|Beta blocker|Antihypertensive|Trandate
bisoprolol|Beta blocker|Antihypertensive|Zebeta
nebivolol|Beta blocker|Antihypertensive|Bystolic
hydrochlorothiazide|Thiazide diuretic|Antihypertensive|HCTZ,Microzide
chlorthalidone|Thiazide diuretic|Antihypertensive|Thalitone
indapamide|Thiazide diuretic|Antihypertensive|Lozol
furosemide|Loop diuretic|Diuretic|Lasix
bumetanide|Loop diuretic|Diuretic|Bumex
torsemide|Loop diuretic|Diuretic|Demadex,Soaanz
spironolactone|Mineralocorticoid antagonist|Diuretic|Aldactone
eplerenone|Mineralocorticoid antagonist|Diuretic|Inspra
acetazolamide|Carbonic anhydrase inhibitor|Diuretic|Diamox
hydralazine|Vasodilator|Antihypertensive|Apresoline
clonidine|Central alpha agonist|Antihypertensive|Catapres
metformin|Biguanide|Antidiabetic|Glucophage,Glumetza,Fortamet
insulin glargine|Long-acting insulin|Antidiabetic|Lantus,Basaglar,Toujeo,Semglee
insulin detemir|Long-acting insulin|Antidiabetic|Levemir
insulin degludec|Long-acting insulin|Antidiabetic|Tresiba
insulin lispro|Rapid-acting insulin|Antidiabetic|Humalog,Admelog,Lyumjev
insulin aspart|Rapid-acting insulin|Antidiabetic|Novolog,Fiasp
insulin regular|Short-acting insulin|Antidiabetic|Humulin R,Novolin R
empagliflozin|SGLT2 inhibitor|Antidiabetic|Jardiance
dapagliflozin|SGLT2 inhibitor|Antidiabetic|Farxiga,Forxiga
canagliflozin|SGLT2 inhibitor|Antidiabetic|Invokana
semaglutide|GLP-1 receptor agonist|Antidiabetic|Ozempic,Wegovy,Rybelsus
liraglutide|GLP-1 receptor agonist|Antidiabetic|Victoza,Saxenda
dulaglutide|GLP-1 receptor agonist|Antidiabetic|Trulicity
tirzepatide|GIP/GLP-1 receptor agonist|Antidiabetic|Mounjaro,Zepbound
sitagliptin|DPP-4 inhibitor|Antidiabetic|Januvia
linagliptin|DPP-4 inhibitor|Antidiabetic|Tradjenta
glipizide|Sulfonylurea|Antidiabetic|Glucotrol
glimepiride|Sulfonylurea|Antidiabetic|Amaryl
glyburide|Sulfonylurea|Antidiabetic|Diabeta,Glynase
pioglitazone|Thiazolidinedione|Antidiabetic|Actos
levetiracetam|Antiseizure (SV2A)|Antiseizure|Keppra,Spritam
brivaracetam|Antiseizure (SV2A)|Antiseizure|Briviact
lamotrigine|Antiseizure (sodium channel)|Antiseizure|Lamictal
carbamazepine|Antiseizure (sodium channel)|Antiseizure|Tegretol,Carbatrol
oxcarbazepine|Antiseizure (sodium channel)|Antiseizure|Trileptal,Oxtellar
eslicarbazepine|Antiseizure (sodium channel)|Antiseizure|Aptiom
phenytoin|Antiseizure (sodium channel)|Antiseizure|Dilantin
fosphenytoin|Antiseizure (sodium channel)|Antiseizure|Cerebyx
lacosamide|Antiseizure (sodium channel)|Antiseizure|Vimpat
valproate|Antiseizure (broad)|Antiseizure|Depakote,Depakene,valproic acid,divalproex
topiramate|Antiseizure (broad)|Antiseizure|Topamax,Trokendi,Qudexy
zonisamide|Antiseizure (broad)|Antiseizure|Zonegran
clobazam|Benzodiazepine|Antiseizure|Onfi,Sympazan
cenobamate|Antiseizure (broad)|Antiseizure|Xcopri
perampanel|Antiseizure (AMPA)|Antiseizure|Fycompa
phenobarbital|Barbiturate|Antiseizure|Luminal
gabapentin|Gabapentinoid|Antiseizure|Neurontin,Gralise
pregabalin|Gabapentinoid|Antiseizure|Lyrica
lorazepam|Benzodiazepine|Benzodiazepine|Ativan
diazepam|Benzodiazepine|Benzodiazepine|Valium,Valtoco
clonazepam|Benzodiazepine|Benzodiazepine|Klonopin
midazolam|Benzodiazepine|Benzodiazepine|Versed,Nayzilam
erenumab|Anti-CGRP monoclonal antibody|Migraine preventive|Aimovig
fremanezumab|Anti-CGRP monoclonal antibody|Migraine preventive|Ajovy
galcanezumab|Anti-CGRP monoclonal antibody|Migraine preventive|Emgality
eptinezumab|Anti-CGRP monoclonal antibody|Migraine preventive|Vyepti
rimegepant|Gepant|Migraine|Nurtec
ubrogepant|Gepant|Migraine|Ubrelvy
atogepant|Gepant|Migraine preventive|Qulipta
zavegepant|Gepant|Migraine|Zavzpret
sumatriptan|Triptan|Migraine|Imitrex
rizatriptan|Triptan|Migraine|Maxalt
zolmitriptan|Triptan|Migraine|Zomig
eletriptan|Triptan|Migraine|Relpax
naratriptan|Triptan|Migraine|Amerge
frovatriptan|Triptan|Migraine|Frova
almotriptan|Triptan|Migraine|Axert
lasmiditan|Ditan|Migraine|Reyvow
onabotulinumtoxinA|Botulinum toxin|Migraine preventive|Botox
donepezil|Cholinesterase inhibitor|Dementia|Aricept
rivastigmine|Cholinesterase inhibitor|Dementia|Exelon
galantamine|Cholinesterase inhibitor|Dementia|Razadyne
memantine|NMDA antagonist|Dementia|Namenda
lecanemab|Anti-amyloid monoclonal antibody|Dementia|Leqembi
donanemab|Anti-amyloid monoclonal antibody|Dementia|Kisunla
aducanumab|Anti-amyloid monoclonal antibody|Dementia|Aduhelm
alteplase|Thrombolytic|Thrombolytic|Activase,tPA,rtPA
tenecteplase|Thrombolytic|Thrombolytic|TNKase,TNK
sertraline|SSRI|Antidepressant|Zoloft
escitalopram|SSRI|Antidepressant|Lexapro
citalopram|SSRI|Antidepressant|Celexa
fluoxetine|SSRI|Antidepressant|Prozac
paroxetine|SSRI|Antidepressant|Paxil
venlafaxine|SNRI|Antidepressant|Effexor
duloxetine|SNRI|Antidepressant|Cymbalta
bupropion|Other antidepressant|Antidepressant|Wellbutrin
mirtazapine|Other antidepressant|Antidepressant|Remeron
trazodone|Other antidepressant|Antidepressant|Desyrel
amitriptyline|Tricyclic|Antidepressant|Elavil
nortriptyline|Tricyclic|Antidepressant|Pamelor
quetiapine|Atypical antipsychotic|Antipsychotic|Seroquel
olanzapine|Atypical antipsychotic|Antipsychotic|Zyprexa
risperidone|Atypical antipsychotic|Antipsychotic|Risperdal
haloperidol|Typical antipsychotic|Antipsychotic|Haldol
omeprazole|Proton pump inhibitor|Gastrointestinal|Prilosec
pantoprazole|Proton pump inhibitor|Gastrointestinal|Protonix
esomeprazole|Proton pump inhibitor|Gastrointestinal|Nexium
famotidine|H2 blocker|Gastrointestinal|Pepcid
prednisone|Corticosteroid|Corticosteroid|Deltasone
methylprednisolone|Corticosteroid|Corticosteroid|Solu-Medrol,Medrol
dexamethasone|Corticosteroid|Corticosteroid|Decadron
levothyroxine|Thyroid hormone|Endocrine|Synthroid,Levoxyl,Euthyrox
ibuprofen|NSAID|Analgesic|Advil,Motrin
naproxen|NSAID|Analgesic|Aleve,Naprosyn
acetaminophen|Analgesic|Analgesic|Tylenol,paracetamol,APAP
levodopa/carbidopa|Dopaminergic|Parkinson|Sinemet,Rytary
pramipexole|Dopamine agonist|Parkinson|Mirapex
ropinirole|Dopamine agonist|Parkinson|Requip
interferon beta|Disease-modifying therapy|Multiple sclerosis|Avonex,Rebif,Betaseron
ocrelizumab|Anti-CD20|Multiple sclerosis|Ocrevus
natalizumab|Anti-integrin|Multiple sclerosis|Tysabri
dimethyl fumarate|Disease-modifying therapy|Multiple sclerosis|Tecfidera
fingolimod|S1P modulator|Multiple sclerosis|Gilenya`;

  // Charlson (Quan 2005 ICD-10 coding). weights: Charlson 1987 and Quan 2011.
  const CHARLSON = [
    ['mi', 'Myocardial infarction', 'I21,I22,I252', 1, 0],
    ['chf', 'Congestive heart failure', 'I099,I110,I130,I132,I255,I420,I425-I429,I43,I50,P290', 1, 2],
    ['pvd', 'Peripheral vascular disease', 'I70,I71,I731,I738,I739,I771,I790,I792,K551,K558,K559,Z958,Z959', 1, 0],
    ['cevd', 'Cerebrovascular disease', 'G45,G46,H340,I60-I69', 1, 0],
    ['dem', 'Dementia', 'F00-F03,F051,G30,G311', 1, 2],
    ['cpd', 'Chronic pulmonary disease', 'I278,I279,J40-J47,J60-J67,J684,J701,J703', 1, 1],
    ['rheum', 'Rheumatic disease', 'M05,M06,M315,M32-M34,M351,M353,M360', 1, 1],
    ['pud', 'Peptic ulcer disease', 'K25-K28', 1, 0],
    ['mld', 'Mild liver disease', 'B18,K700-K703,K709,K713-K715,K717,K73,K74,K760,K762-K764,K768,K769,Z944', 1, 2],
    ['diab', 'Diabetes without complications', 'E100,E101,E106,E108,E109,E110,E111,E116,E118,E119,E120,E121,E126,E128,E129,E130,E131,E136,E138,E139,E140,E141,E146,E148,E149', 1, 0],
    ['diabwc', 'Diabetes with complications', 'E102-E105,E107,E112-E115,E117,E122-E125,E127,E132-E135,E137,E142-E145,E147', 2, 1],
    ['hp', 'Hemiplegia or paraplegia', 'G041,G114,G801,G802,G81,G82,G830-G834,G839', 2, 2],
    ['rend', 'Renal disease', 'I120,I131,N032-N037,N052-N057,N18,N19,N250,Z490-Z492,Z940,Z992', 2, 1],
    ['canc', 'Any malignancy (not skin)', 'C00-C26,C30-C34,C37-C41,C43,C45-C58,C60-C76,C81-C85,C88,C90-C97', 2, 2],
    ['msld', 'Moderate or severe liver disease', 'I850,I859,I864,I982,K704,K711,K721,K729,K765,K766,K767', 3, 4],
    ['metacanc', 'Metastatic solid tumour', 'C77-C80', 6, 6],
    ['aids', 'HIV/AIDS', 'B20-B22,B24', 6, 4],
  ];
  // Elixhauser (Quan 2005 ICD-10 coding), van Walraven 2009 weights
  const ELIX = [
    ['chf', 'Congestive heart failure', 'I099,I110,I130,I132,I255,I420,I425-I429,I43,I50,P290', 7],
    ['carit', 'Cardiac arrhythmias', 'I441-I443,I456,I459,I47-I49,R000,R001,R008,T821,Z450,Z950', 5],
    ['valv', 'Valvular disease', 'A520,I05-I08,I091,I098,I34-I39,Q230-Q233,Z952-Z954', -1],
    ['pcd', 'Pulmonary circulation disorders', 'I26,I27,I280,I288,I289', 4],
    ['pvd', 'Peripheral vascular disorders', 'I70,I71,I731,I738,I739,I771,I790,I792,K551,K558,K559,Z958,Z959', 2],
    ['hypunc', 'Hypertension, uncomplicated', 'I10', 0],
    ['hypc', 'Hypertension, complicated', 'I11-I13,I15', 0],
    ['para', 'Paralysis', 'G041,G114,G801,G802,G81,G82,G830-G834,G839', 7],
    ['ond', 'Other neurological disorders', 'G10-G13,G20-G22,G254,G255,G312,G318,G319,G32,G35-G37,G40,G41,G931,G934,R470,R56', 6],
    ['cpd', 'Chronic pulmonary disease', 'I278,I279,J40-J47,J60-J67,J684,J701,J703', 3],
    ['diabunc', 'Diabetes, uncomplicated', 'E100,E101,E109,E110,E111,E119,E120,E121,E129,E130,E131,E139,E140,E141,E149', 0],
    ['diabc', 'Diabetes, complicated', 'E102-E108,E112-E118,E122-E128,E132-E138,E142-E148', 0],
    ['hypothy', 'Hypothyroidism', 'E00-E03,E890', 0],
    ['rf', 'Renal failure', 'I120,I131,N18,N19,N250,Z490-Z492,Z940,Z992', 5],
    ['ld', 'Liver disease', 'B18,I85,I864,I982,K70,K711,K713-K715,K717,K72-K74,K760,K762-K769,Z944', 11],
    ['pud', 'Peptic ulcer disease, no bleeding', 'K257,K259,K267,K269,K277,K279,K287,K289', 0],
    ['aids', 'HIV/AIDS', 'B20-B22,B24', 0],
    ['lymph', 'Lymphoma', 'C81-C85,C88,C96,C900,C902', 9],
    ['metacanc', 'Metastatic cancer', 'C77-C80', 12],
    ['solidtum', 'Solid tumour without metastasis', 'C00-C26,C30-C34,C37-C41,C43,C45-C58,C60-C76,C97', 4],
    ['rheumd', 'Rheumatoid arthritis or collagen vascular disease', 'L940,L941,L943,M05,M06,M08,M120,M123,M30,M310-M313,M32-M35,M45,M461,M468,M469', 0],
    ['coag', 'Coagulopathy', 'D65-D68,D691,D693-D696', 3],
    ['obes', 'Obesity', 'E66', -4],
    ['wloss', 'Weight loss', 'E40-E46,R634,R64', 6],
    ['fed', 'Fluid and electrolyte disorders', 'E222,E86,E87', 5],
    ['blane', 'Blood loss anaemia', 'D500', -2],
    ['dane', 'Deficiency anaemia', 'D508,D509,D51-D53', -2],
    ['alcohol', 'Alcohol abuse', 'F10,E52,G621,I426,K292,K700,K703,K709,T51,Z502,Z714,Z721', 0],
    ['drug', 'Drug abuse', 'F11-F16,F18,F19,Z715,Z722', -7],
    ['psycho', 'Psychoses', 'F20,F22-F25,F28,F29,F302,F312,F315', 0],
    ['depre', 'Depression', 'F204,F313-F315,F32,F33,F341,F412,F432', -3],
  ];
  const SCALES = {
    nihss: { name: 'NIHSS', items: [['1a Level of consciousness', 0, 3], ['1b LOC questions', 0, 2], ['1c LOC commands', 0, 2], ['2 Best gaze', 0, 2], ['3 Visual', 0, 3], ['4 Facial palsy', 0, 3], ['5a Motor arm left', 0, 4], ['5b Motor arm right', 0, 4], ['6a Motor leg left', 0, 4], ['6b Motor leg right', 0, 4], ['7 Limb ataxia', 0, 2], ['8 Sensory', 0, 2], ['9 Best language', 0, 3], ['10 Dysarthria', 0, 2], ['11 Extinction and inattention', 0, 2]], bands: [[0, 0, 'No stroke symptoms'], [1, 4, 'Minor'], [5, 15, 'Moderate'], [16, 20, 'Moderate to severe'], [21, 42, 'Severe']], note: 'Untestable items (UN) count as missing.' },
    phq9: { name: 'PHQ-9', items: Array.from({ length: 9 }, (_, i) => [`Item ${i + 1}`, 0, 3]), bands: [[0, 4, 'Minimal'], [5, 9, 'Mild'], [10, 14, 'Moderate'], [15, 19, 'Moderately severe'], [20, 27, 'Severe']], flag: { item: 8, min: 1, text: 'item 9 (thoughts of self-harm) above 0: follow your safety protocol' } },
    gad7: { name: 'GAD-7', items: Array.from({ length: 7 }, (_, i) => [`Item ${i + 1}`, 0, 3]), bands: [[0, 4, 'Minimal'], [5, 9, 'Mild'], [10, 14, 'Moderate'], [15, 21, 'Severe']] },
    moca: { name: 'MoCA', items: [['Visuospatial and executive', 0, 5], ['Naming', 0, 3], ['Attention', 0, 6], ['Language', 0, 3], ['Abstraction', 0, 2], ['Delayed recall', 0, 5], ['Orientation', 0, 6]], bands: [[26, 30, 'Normal (26 or more)'], [0, 25, 'Below 26']], edu: true },
    mrs: { name: 'Modified Rankin Scale', items: [['mRS', 0, 6]], bands: [[0, 2, 'Good outcome (0–2)'], [3, 6, 'Poor outcome (3–6)']] },
    barthel: { name: 'Barthel Index', items: [['Feeding', 0, 10], ['Bathing', 0, 5], ['Grooming', 0, 5], ['Dressing', 0, 10], ['Bowels', 0, 10], ['Bladder', 0, 10], ['Toilet use', 0, 10], ['Transfers', 0, 15], ['Mobility', 0, 15], ['Stairs', 0, 10]], bands: [[0, 20, 'Total dependence'], [21, 60, 'Severe dependence'], [61, 90, 'Moderate dependence'], [91, 99, 'Slight dependence'], [100, 100, 'Independent']] },
    ess: { name: 'Epworth Sleepiness Scale', items: Array.from({ length: 8 }, (_, i) => [`Item ${i + 1}`, 0, 3]), bands: [[0, 10, 'Normal'], [11, 24, 'Excessive daytime sleepiness']] },
  };
  // term: [PubMed MeSH, Emtree, synonyms]
  const MESH = {
    stroke: ['Stroke', 'cerebrovascular accident', 'stroke, cerebrovascular accident, CVA, brain infarction'],
    'ischemic stroke': ['Ischemic Stroke', 'brain ischemia', 'ischemic stroke, ischaemic stroke, cerebral infarction'],
    'intracerebral hemorrhage': ['Cerebral Hemorrhage', 'brain hemorrhage', 'intracerebral hemorrhage, intracerebral haemorrhage, ICH, cerebral hemorrhage'],
    'subarachnoid hemorrhage': ['Subarachnoid Hemorrhage', 'subarachnoid hemorrhage', 'subarachnoid hemorrhage, subarachnoid haemorrhage, SAH'],
    'cerebral amyloid angiopathy': ['Cerebral Amyloid Angiopathy', 'cerebral amyloid angiopathy', 'cerebral amyloid angiopathy, CAA, congophilic angiopathy'],
    microbleeds: ['', 'cerebral microbleed', 'microbleed*, micro-bleed*, microhemorrhage*, microhaemorrhage*, CMB'],
    'superficial siderosis': ['Hemosiderosis', 'superficial siderosis', 'superficial siderosis, cortical superficial siderosis, cSS'],
    'small vessel disease': ['Cerebral Small Vessel Diseases', 'cerebral small vessel disease', 'small vessel disease, SVD, microangiopathy'],
    'white matter hyperintensities': ['Leukoaraiosis', 'leukoaraiosis', 'white matter hyperintensit*, WMH, leukoaraiosis, white matter lesion*'],
    'alzheimer disease': ['Alzheimer Disease', 'Alzheimer disease', "Alzheimer*, Alzheimer's disease, AD"],
    dementia: ['Dementia', 'dementia', 'dementia, neurocognitive disorder*'],
    'lewy body disease': ['Lewy Body Disease', 'diffuse Lewy body disease', 'Lewy body, DLB, LBD'],
    'frontotemporal dementia': ['Frontotemporal Lobar Degeneration', 'frontotemporal dementia', 'frontotemporal, FTD, FTLD'],
    migraine: ['Migraine Disorders', 'migraine', 'migraine*'],
    cgrp: ['Calcitonin Gene-Related Peptide', 'calcitonin gene related peptide', 'CGRP, calcitonin gene-related peptide, erenumab, fremanezumab, galcanezumab, eptinezumab, gepant*'],
    triptans: ['Tryptamines', 'triptan derivative', 'triptan*, sumatriptan, rizatriptan, zolmitriptan, eletriptan'],
    'intracranial aneurysm': ['Intracranial Aneurysm', 'intracranial aneurysm', 'intracranial aneurysm*, cerebral aneurysm*, brain aneurysm*, UIA'],
    epilepsy: ['Epilepsy', 'epilepsy', 'epilep*'],
    seizures: ['Seizures', 'seizure', 'seizure*, convulsion*'],
    'idiopathic intracranial hypertension': ['Pseudotumor Cerebri', 'pseudotumor cerebri', 'idiopathic intracranial hypertension, IIH, pseudotumor cerebri, pseudotumour cerebri'],
    moyamoya: ['Moyamoya Disease', 'moyamoya disease', 'moyamoya'],
    'atrial fibrillation': ['Atrial Fibrillation', 'heart atrium fibrillation', 'atrial fibrillation, AF, AFib'],
    anticoagulants: ['Anticoagulants', 'anticoagulant agent', 'anticoagula*, apixaban, rivaroxaban, dabigatran, edoxaban, warfarin, DOAC, NOAC'],
    'antiseizure medications': ['Anticonvulsants', 'anticonvulsive agent', 'antiseizure, anti-seizure, antiepileptic*, anticonvulsant*'],
    dress: ['Drug Hypersensitivity Syndrome', 'drug reaction with eosinophilia and systemic symptoms', 'DRESS, drug reaction with eosinophilia, drug hypersensitivity syndrome, DIHS'],
    mri: ['Magnetic Resonance Imaging', 'nuclear magnetic resonance imaging', 'MRI, magnetic resonance imaging, MR imaging'],
    'susceptibility weighted imaging': ['Magnetic Resonance Imaging', 'susceptibility weighted imaging', 'susceptibility weighted, SWI, gradient echo, T2 star, T2-star'],
    thrombolysis: ['Thrombolytic Therapy', 'fibrinolytic therapy', 'thromboly*, alteplase, tenecteplase, tPA'],
    thrombectomy: ['Thrombectomy', 'thrombectomy', 'thrombectomy, endovascular therapy, EVT'],
    leiomyoma: ['Leiomyoma', 'uterus myoma', 'fibroid*, leiomyoma*, myoma*'],
    endometriosis: ['Endometriosis', 'endometriosis', 'endometriosis'],
    adenomyosis: ['Adenomyosis', 'adenomyosis', 'adenomyosis'],
    prevalence: ['Prevalence', 'prevalence', 'prevalence, frequency, proportion'],
    'cohort studies': ['Cohort Studies', 'cohort analysis', 'cohort, retrospective, prospective, registry'],
    'risk factors': ['Risk Factors', 'risk factor', 'risk factor*, predictor*, association*'],
    'electroencephalography': ['Electroencephalography', 'electroencephalography', 'EEG, electroencephalogra*'],
    'machine learning': ['Machine Learning', 'machine learning', 'machine learning, deep learning, artificial intelligence, neural network*'],
    'cortical thickness': ['Cerebral Cortex', 'brain cortex', 'cortical thickness, cortical thinning'],
  };
  const KNOWN_ACRONYMS = 'MRI,CT,DNA,RNA,HIV,AIDS,ICU,USA,US,UK,BMI,SD,SE,CI,OR,HR,RR,IQR,ANOVA,ICD,EEG,ECG,EKG,PET,COVID,SARS,WHO,NIH,FDA,IRB,PCR,IgG,IgM,pH,mRNA,UTC,II,III,IV,VI,VII,VIII,IX,XI,XII'.split(',');
  const api = { DRUGS, CHARLSON, ELIX, SCALES, MESH, KNOWN_ACRONYMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RTRef = api;
})(typeof window !== 'undefined' ? window : globalThis);
