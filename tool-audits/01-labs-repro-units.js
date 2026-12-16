const E=require(__dirname+'/../source/app/engine.js');
const base={labHeader:0,labMap:{mrn:0,lab:1,value:2,unit:3,range:-1,date:4},plausibility:true,dateOrder:'auto',censored:'keep',random:()=>0.5,anchorMode:'none',dup:{exact:true}};
const t=(lab,v,u)=>{const r=E.run({...base,labRows:[['MRN','Test','Result','Unit','Date'],['1',lab,v,u,'2024-03-01']]}).recs[0];console.log(`${lab} ${v} "${u}" ->`,r.num,r.unit,'|',r.excluded||'kept','|',r.flags.join('; '));};
t('Creatinine','10','mg/L'); t('Creatinine','0.09','mmol/L'); t('Creatinine','90','nmol/L'); t('Glucose','100','mg/L'); t('Hemoglobin','130','g/L'); t('Hemoglobin','13','g/l'); t('CRP','5','mg/dl'); t('Platelets','250','10*3/uL'); t('Potassium','4.1','mg/dL'); t('Sodium','140','mmol');
console.log('---');
t('BUN','14','mg/L'); t('Calcium','95','mg/L'); t('Bilirubin','8','mg/L'); t('Albumin','40','g/L'); t('Magnesium','20','mg/L'); t('Uric acid','60','mg/L'); t('Phosphate','35','mg/L'); t('Triglycerides','1500','mg/L'); t('Cholesterol','2000','mg/L');
