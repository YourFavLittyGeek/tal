const {JSDOM}=require('jsdom');
const html=require('fs').readFileSync('./index.test.html','utf8');
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){w.ResizeObserver=class{observe(){}unobserve(){}disconnect(){}};w.TextEncoder=require('util').TextEncoder;w.matchMedia=()=>({matches:true,addEventListener(){}});}});
setTimeout(()=>{const w=dom.window,d=w.document;w.scrollTo=()=>{};const click=e=>e.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
click(d.querySelector('.rt-top [data-act=menu]'));console.log('open',d.body.classList.contains('nav-open'));
click(d.querySelector('.rt-scrim'));console.log('closed by scrim',!d.body.classList.contains('nav-open'));
click(d.querySelector('.rt-top [data-act=menu]'));click(d.querySelector('[data-go="tool:merge"]')||d.querySelector('.rt-nav [data-go^="tool:"]'));console.log('closed on pick',!d.body.classList.contains('nav-open'),'view',w.RTApp.S.view);
process.exit(0)},800);
