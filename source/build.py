import sys
t=open('template.html').read()
for k,f in [('XLSX','/tmp/package/dist/xlsx.full.min.js'),('ENGINE','engine.js'),('XLSXW','xlsxw.js'),('SAMPLE','sample.js'),('UI','ui.js')]:
    js=open(f,encoding='utf-8').read()
    if k=='XLSX': js=js.replace('\ufffd','\\ufffd')
    assert '</script' not in js.lower(), f
    t=t.replace('/*%s*/'%k, js, 1)
open('index.html','w').write(t)
print(len(t))
