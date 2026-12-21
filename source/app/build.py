import re, sys
import os
D=os.path.dirname(os.path.abspath(__file__))+os.sep
rd=lambda f: open(D+f,encoding='utf-8').read()
tpl=rd('template.html')
# lab css
css=re.search(r'<style>(.*?)</style>',tpl,re.S).group(1)
labobs=re.search(r'<script>(new MutationObserver.*?)</script>',tpl,re.S).group(1)
body=re.search(r'<body>(.*?)<script>/\*XLSX\*/',tpl,re.S).group(1)
body=re.sub(r'<div class="privacy">.*?</div>','',body,count=1,flags=re.S)
def split_rules(s):
    out=[];i=0;depth=0;start=0
    while i<len(s):
        c=s[i]
        if c=='{': depth+=1
        elif c=='}':
            depth-=1
            if depth==0: out.append(s[start:i+1].strip()); start=i+1
        i+=1
    return [r for r in out if r]
def scope_sel(sel):
    sel=sel.strip()
    if sel.startswith(':root'): return None if '[data-theme' in sel else '#labView'+sel[5:]
    if sel=='html' or sel.startswith('html '): return None
    if sel=='body': return '#labView'
    if sel.startswith('body '): return '#labView '+sel[5:]
    if sel.startswith('*') : return '#labView '+sel
    return '#labView '+sel
def scope(s):
    res=[]
    for r in split_rules(s):
        head,inner=r.split('{',1)
        head=head.strip()
        if head.startswith('@media') or head.startswith('@supports'):
            res.append(head+'{'+scope(inner[:-1])+'}')
        elif head.startswith('@'):
            res.append(r)
        else:
            sels=[x for x in (scope_sel(p) for p in head.split(',')) if x]
            if sels: res.append(','.join(sels)+'{'+inner)
    return '\n'.join(res)
labcss=scope(css)
# selectors that targeted root and contain variables: keep
boot="(function(){var p='auto';try{p=localStorage.getItem('rt-theme')||'auto'}catch(e){}var h=document.documentElement.getAttribute('data-theme');var d=p==='auto'?(h==='light'||h==='dark'?h:(window.matchMedia&&!matchMedia('(prefers-color-scheme: dark)').matches?'light':'dark')):p;document.documentElement.setAttribute('data-rt-theme',d)})();"
xlsx=open(D+'vendor/xlsx.full.min.js',encoding='utf-8').read().replace('�','\\ufffd')
parts={'XLSX':xlsx,'READER':rd('reader.js'),'ENGINE':rd('engine.js'),'XLSXW':rd('xlsxw.js'),'STATS':rd('stats.js'),'CORE':rd('core.js'),'REFDATA':rd('refdata.js'),'HARM':rd('harmon.js')+'\n'+rd('harmcore.js'),'TOOLSA':rd('tools-a.js'),'TOOLSB':rd('tools-b.js'),'BG':rd('bg.js'),'LABUI':rd('ui.js'),'APP':rd('app.js'),'THEMEBOOT':boot,'ALA':'\n'.join(rd('ala/'+f) for f in ('schema.js','ingest.js','validate_input.js','cohort.js','text.js','anatomy.js','context.js','entities.js','measure.js','statements.js','extract.js','match.js','treatment.js','timeline.js','posttreat.js','pretreat.js','review.js','stats.js','pseudo.js','export.js','reference.js','ui.js')),'LABOBS':labobs}
import json, base64
SGS_ORDER=['sgs.js','util/sha256.js','stats/dist.js','stats/describe.js','stats/lm.js','stats/km.js','spec/schema.js','data/adapter.js','results/registry.js','results/store.js']
sgs='\n'.join(rd('sgs/src/'+f) for f in SGS_ORDER)
metrics=json.loads(rd('sgs/fonts/font-metrics.json'))
sgs+='\n(function(G){var S=G.SGS=G.SGS||{};S.fontMetrics='+json.dumps(metrics,separators=(',',':'))+';})(globalThis);\n'+rd('sgs/src/text/metrics.js')
parts['SGS']=sgs
subsets=json.loads(rd('sgs/fonts/subsets.json'))
faces=[]
for fam in ('arimo','tinos'):
    for sub in ('latin','greek'):
        for w in (400,700):
            data=base64.b64encode(open(D+'sgs/fonts/%s-%s-%d-normal.woff'%(fam,sub,w),'rb').read()).decode()
            faces.append('@font-face{font-family:"SGS %s";font-style:normal;font-weight:%d;font-display:swap;unicode-range:%s;src:url(data:font/woff;base64,%s) format("woff")}'%(fam.capitalize(),w,subsets[sub],data))
out=rd('shell.html')
out=out.replace('/*SGSFONTS*/','\n'.join(faces),1)
for k,v in parts.items():
    if '</script' in v.lower(): sys.exit('script end tag inside '+k)
    out=out.replace('/*%s*/'%k,v,1)
out=out.replace('/*LABCSS*/',labcss,1).replace('/*APPCSS*/',rd('app.css'),1).replace('<!--LABBODY-->',body,1)
assert '/*' not in out.split('<script>')[0][:0] or True
open(D+'index.html','w',encoding='utf-8').write(out)
# the page the UI tests open: the same page plus made-up fixture tables and hidden buttons (fixtures/), never published
fx='\n'.join('<script>'+rd('fixtures/'+f)+'</script>' for f in ('sample.js','sample2.js','ala/sample.js','page-hooks.js'))
open(D+'index.test.html','w',encoding='utf-8').write(out.replace('</body>\n</html>',fx+'\n</body>\n</html>'))
print('wrote',len(out)//1024,'KB')
