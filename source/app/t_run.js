const RT=require('./core.js');require('./tools-a.js');require('./tools-b.js');require('./fixtures/sample2.js');
const ws=RT.sampleWorkspace();const T=ws.tables;
const ctx={ws};
const runs=[
 ['labclean',{main:T['Lab export']},{}],
 ['labmatch',{main:T['Lab export'],other:T['MRI dates']},{}],
 ['labs',{main:T['Lab export']},{fixdate:'2023-06-01',before:365,after:365}],
 ['merge',{main:T['Cohort'],other:T['PHQ-9 survey']},{}],
 ['diff',{main:T['Cohort v2'],other:T['Cohort v1']},{}],
 ['index',{main:T['Diagnoses']},{terms:'I61'}],
 ['exposure',{main:T['Cohort'],other:T['Medications']},{}],
 ['tte',{main:T['Cohort'],other:T['Diagnoses']},{edate:'Diagnosis Date'}],
 ['pdc',{main:T['Pharmacy fills']},{}],
 ['recode',{main:T['Cohort']},{col:'Smoking status'}],
 ['recode',{main:T['Cohort']},{col:'Race',preset:'race'}],
 ['harmonize',{main:T['Cohort']},{cols:['Diabetes','Heart failure','Sex']}],
 ['harmonize',{main:T['Cohort']},{}],
 ['harmonize',{main:T['Cohort']},{cols:['Race'],raceStd:'2024',split:true,out:'add',style:'codes',map:[{col:'Race',from:'Other',to:'Some other race'}]}],
 ['logic',{main:T['Cohort']},{}],
 ['dupes',{main:T['Patient registry']},{min:0.85}],
 ['medsnorm',{main:T['Medications']},{}],
 ['phenotype',{main:T['Cohort']},{crit:[{label:'I10 code',table:'Diagnoses',col:'ICD-10 Code',test:'code',value:'I10',n:1},{label:'HTN flag',table:'Cohort',col:'Hypertension',test:'yes'}],idx:'Index Date'}],
 ['comorb',{main:T['Diagnoses'],other:T['Cohort']},{pidx:'Index Date'}],
 ['riskscores',{main:T['Cohort']},{female:'F, Female',male:'M, Male'}], // second pass: the female values are now required (Selim, Dec 16 2026)
 ['scales',{main:T['PHQ-9 survey']},{items:T['PHQ-9 survey'].cols.slice(1,10),maxMiss:1}],
 ['textmine',{main:T['MRI reports']},{}],
 ['testchoose',{main:T['Cohort']},{out:'NIHSS admission',grp:'Anticoagulant'}],
 ['testchoose',{main:T['Cohort']},{out:'ICH at follow-up',grp:'Anticoagulant'}],
 ['testchoose',{},{}],
 ['psm',{main:T['Cohort']},{trt:'Anticoagulant',covs:['Age','Sex','Hypertension','Diabetes']}],
 ['sens',{main:T['Cohort']},{out:'ICH at follow-up',exp:'Anticoagulant',covs:['Age','Hypertension'],vars:[{label:'No covariates',kind:'nocov'},{label:'Exclude age 212',kind:'exclge',col:'Age',value:'120'},{label:'mRS 3+ outcome',kind:'ocut',col:'mRS 90 days',value:'3'}]}],
 ['redcap',{main:T['Cohort']},{}],
 ['statsexport',{main:T['Cohort']},{}],
 ['deid',{main:T['MRI reports']},{shift:true,scrub:['Report Text']}],
 ['search',{},{humans:true,from:2010,design:'obs'}],
 ['numcheck',{},{text:RT.SAMPLE_TEXT.numcheck}],
 ['refcheck',{},{body:RT.SAMPLE_TEXT.body,refs:RT.SAMPLE_TEXT.refs}],
];
let bad=0;
for(const [id,inp,p] of runs){
  try{const o=RT.runTool(RT.byId[id],inp,p,ctx);const t=o.table;
   console.log(`OK ${id} ${o.ms}ms rows=${t?t.rows.length:'-'} cols=${t?t.cols.length:'-'} extras=${o.extras.map(e=>e.name+':'+e.table.rows.length).join(',')} rep=${o.report.map(r=>r.type).join(',')}`);
   if(process.argv[2]===id){console.log(t.cols.join(' | '));t.rows.slice(0,+process.argv[3]||6).forEach(r=>console.log(JSON.stringify(r).slice(0,400)));console.log(JSON.stringify(o.report).slice(0,1500));}
  }catch(e){bad++;console.log('FAIL',id,e.stack.split('\n').slice(0,3).join(' / '));}
}
console.log('fails',bad);
