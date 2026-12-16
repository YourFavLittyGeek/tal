// Made-up data only. Verifies suspected Labs defects against the engine and the pipeline tool.
const path=__dirname+'/../source/app/';
const RT=require(path+'core.js');require(path+'tools-a.js');require(path+'tools-b.js');
const E=require(path+'engine.js');
const out=(k,v)=>console.log('['+k+']',typeof v==='string'?v:JSON.stringify(v));
// 1 analyte detection
for (const n of ['BUN/Creatinine ratio','Non-HDL cholesterol','LDL/HDL ratio','Cholesterol/HDL ratio','Phosphatase, alkaline','Alkaline phosphatase','Free calcium','Ionized calcium','Calcium, ionized','Urea','eGFR','Creatinine clearance','Hemoglobin A1c','Glucose, urine','Creatinine, urine','Albumin, urine'])
  out('detect '+n, E.detectAnalyte(n)||'(none)');
const base={labHeader:0,labMap:{mrn:0,lab:1,value:2,unit:3,range:-1,date:4},plausibility:true,dateOrder:'auto',censored:'keep',random:()=>0.5};
const run=(rows,extra)=>E.run({...base,labRows:[['MRN','Test','Result','Unit','Date'],...rows],...extra});
// 2 near-repeat removal with date-only exports
let r=run([['1','Sodium','140','mmol/L','2024-03-01'],['1','Sodium','142','mmol/L','2024-03-01'],['1','Sodium','150','mmol/L','2024-03-01']],{anchorMode:'none',dup:{exact:true,perDay:false,keep:'first'}});
out('dedupe kept', r.recs.filter(x=>!x.excluded).map(x=>x.num)); out('dedupe excluded', r.recs.filter(x=>x.excluded).map(x=>x.num+':'+x.excluded));
// 3 blank unit glucose
r=run([['2','Glucose','5.5','','2024-03-01'],['2','Glucose','99','mg/dL','2024-03-02']],{anchorMode:'none',dup:{exact:true}});
out('blank unit glucose', r.recs.map(x=>({n:x.num,u:x.unit,ex:x.excluded,f:x.flags})));
// 3b all blank units for a lab in mmol/L
r=run([['3','Glucose','5.5','','2024-03-01'],['3','Glucose','6.1','','2024-03-02']],{anchorMode:'none',dup:{exact:true}});
out('all-blank glucose', r.recs.map(x=>({n:x.num,u:x.unit,ex:x.excluded})));
// 4 Urea mg/dL vs BUN
r=run([['4','Urea','40','mg/dL','2024-03-01']],{anchorMode:'none',dup:{exact:true}});
out('urea 40 mg/dL ->', r.recs.map(x=>({lab:x.lab,n:x.num,u:x.unit})));
// 5 free calcium
r=run([['5','Calcium, ionized','1.2','mmol/L','2024-03-01'],['5','Free calcium','1.2','mmol/L','2024-03-01']],{anchorMode:'none',dup:{exact:true}});
out('ionized/free calcium ->', r.recs.map(x=>({orig:x.labOrig,lab:x.lab,n:x.num,u:x.unit,ex:x.excluded})));
// 6 qualifier in wide table
r=run([['6','Troponin T','<6','ng/L','2024-03-01'],['6','Creatinine','1.0','mg/dL','2024-03-01']],{anchorMode:'fixed',fixedDate:Date.UTC(2024,2,1),fixedLabel:'Fixed date',before:5,after:5,pick:'nearest',multi:'first'});
let T=E.tables(r,{}); let w=T.find(s=>s.name==='One row per patient'); out('wide head',w.head); out('wide row',w.rows[0]);
let mv=T.find(s=>s.name==='Matched values'); out('matched head',mv.head); out('matched rows',mv.rows);
// 7 pipeline labs tool with multi=each
const lab={cols:['MRN','Test','Result','Unit','Date'],rows:[['7','Creatinine','1.0','mg/dL','2024-03-01'],['7','Creatinine','1.4','mg/dL','2024-06-01']]};
const anc={cols:['MRN','MRI date'],rows:[['7','2024-03-02'],['7','2024-06-02']]};
for (const m of ['first','last','each']) { try { const o=RT.runTool(RT.byId.labs,{main:lab,other:anc},{amrn:'MRN',adate:'MRI date',multi:m,before:30,after:30},{}); out('pipeline multi='+m, o.table.rows); } catch(e){ out('pipeline multi='+m+' ERROR', e.message); } }
// 8 engine default multi when not passed
r=E.run({...base,labRows:[['MRN','Test','Result','Unit','Date'],['8','Creatinine','1.0','mg/dL','2024-03-01'],['8','Creatinine','2.0','mg/dL','2024-06-01']],anchorMode:'sheet',anchorRows:[['MRN','D'],['8','2024-03-01'],['8','2024-06-01']],anchorHeader:0,anchorMap:{mrn:0,dates:[{col:1,name:'D'}],label:-1},before:2,after:2,pick:'nearest'});
out('engine no-multi wide', E.tables(r,{}).find(s=>/One row/.test(s.name)).rows); out('engine no-multi log', r.log.filter(x=>/earliest|latest|more than one/i.test(x)));
// 9 conflict note with pick=max
r=run([['9','Potassium','4.0','mmol/L','2024-03-01'],['9','Potassium','5.5','mmol/L','2024-03-01']],{anchorMode:'fixed',fixedDate:Date.UTC(2024,2,1),fixedLabel:'F',before:3,after:3,pick:'max',multi:'first'});
mv=E.tables(r,{}).find(s=>s.name==='Matched values'); out('conflict pick=max', mv.rows);
// 10 parseDate of numbers
for (const d of [2024,45000,'03/04/2024','3/4/24','1/1/49','1/1/50']) out('parseDate '+d, (x=>x==null?null:new Date(x).toISOString().slice(0,10))(E.parseDate(d,'auto')));
