const RT=require('./core.js');require('./tools-a.js');require('./tools-b.js');require('./fixtures/sample2.js');
for(const t of RT.tools) console.log(t.id,t.group,'|',t.inputs.map(i=>i.key+(i.need===false?'?':'')).join(','),'|',t.params.map(p=>p.key+':'+p.type+(p.def!==undefined?'='+JSON.stringify(p.def).slice(0,20):'')).join(' '));
const ws=RT.sampleWorkspace();for(const [n,t] of Object.entries(ws.tables)) console.log(n,t.rows.length,t.cols.join('|'));
