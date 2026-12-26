import {capture} from '/dist/index.js';
import {fontData} from '/font-fixture.mjs';
const root=document.querySelector('#fixture'),output=document.querySelector('#results');
const expect=(v,msg)=>{if(!v)throw Error(msg);};
const css=text=>{const el=document.createElement('style');el.textContent=text;document.head.append(el);return el;};
const results={};
async function pixels(options){
 const shot=await capture(root,options);
 try{
  const svg=(await shot.toSvg()).value,canvas=(await shot.toCanvas()).value;
  return {svg,width:canvas.width,height:canvas.height,data:canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data};
 }finally{shot.dispose();}
}
const same=(a,b)=>a.width===b.width&&a.height===b.height&&a.data.every((v,i)=>v===b.data[i]);
async function check(name,run){try{await run();results[name]='passed';}catch(e){results[name]=`failed ${e.code??e.message}`;}finally{root.innerHTML='';root.removeAttribute('style');}}
// The engine keeps consumed inline custom properties next to resolved values.
async function variable(name,html,rules,reference){
 await check(name,async()=>{
  const style=css(rules);
  try{
   root.innerHTML=html;const before=root.outerHTML,actual=await pixels();
   expect(root.outerHTML===before,'source changed');expect(!/--[a-z]|var\(/.test(actual.svg.replace(/<!--|-->/g,'')),'custom property in output');
   root.innerHTML=reference;expect(same(actual,await pixels()),'pixel comparison');
  }finally{style.remove();}
 });
}
await variable('inline-progress','<div class="bar" style="--p:40%"></div>','.bar{height:8px;width:var(--p);background:red}','<div style="height:8px;width:40%;background:red"></div>');
await variable('inline-both','<div style="--c:red;width:50px;height:9px;background:var(--c)">A</div>','','<div style="width:50px;height:9px;background:red">A</div>');
await variable('inherited','<div style="--c:red;--p:30px;width:var(--p)"><p class="q">A</p></div>','.q{margin:0;color:var(--c);width:var(--p)}','<div style="width:30px"><p style="margin:0;color:red;width:30px">A</p></div>');
await variable('generated','<div class="g" style="--c:red;--p:20px;height:var(--p)"></div>','.g::before{content:"";display:block;width:var(--p);height:10px;background:var(--c)}','<div class="r" style="height:20px"></div><style>.r::before{content:"";display:block;width:20px;height:10px;background:red}</style>');
await check('unresolved-url-in-variable',async()=>{
 root.innerHTML='<div style="--u:url(https://unknown.invalid/a.png);--h:9px;height:var(--h);background:red"></div>';
 expect(!(await pixels()).svg.includes('unknown.invalid'),'private URL in output');
});
const canvas=document.createElement('canvas');canvas.width=canvas.height=8;const c=canvas.getContext('2d');c.fillStyle='red';c.fillRect(0,0,8,8);
const png=await new Promise(r=>canvas.toBlob(r)),font=Uint8Array.from(atob(fontData.split(',')[1]),ch=>ch.charCodeAt(0));
for(const [name,type,ok] of [['image-parameter','image/png;charset=utf-8',true],['image-unknown','application/octet-stream',false]])await check(name,async()=>{
 const url=URL.createObjectURL(png);
 try{root.innerHTML=`<img src="${url}">`;await root.firstChild.decode();let code;
  try{expect((await pixels({resources:{resolve:async()=>new Blob([png],{type})}})).data.some((v,i)=>i%4===0&&v===255),'image missing');}catch(e){code=e.code??e.message;}
  expect(ok?!code:code==='RESOURCE_UNVERIFIABLE',`unexpected ${code}`);
 }finally{URL.revokeObjectURL(url);}
});
for(const [name,type,bytes,ok] of [['font-octet','application/octet-stream',font,true],['font-legacy','application/x-font-ttf',font,true],['font-parameter','font/ttf; charset=binary',font,true],['font-html','text/html',font,false],['font-bad-bytes','application/octet-stream',new TextEncoder().encode('<html>'),false]])await check(name,async()=>{
 const style=css(`@font-face{font-family:Mime;src:url("${fontData}")}#fixture{font-family:Mime}`);
 try{await document.fonts.load('16px Mime','A');root.textContent='A';let code;
  try{expect((await pixels({resources:{resolve:async()=>new Blob([bytes],{type})}})).svg.includes(fontData),'font missing');}catch(e){code=e.code??e.message;}
  expect(ok?!code:code==='RESOURCE_UNVERIFIABLE',`unexpected ${code}`);
 }finally{style.remove();}
});

// A class such as "c3" must not receive rules from the engine namespace.
await check('engine-class-names',async()=>{
 const html=name=>`<p style="color:blue">x</p><div style="border:2px solid red"><b>y</b><div class="${name}" style="width:60px;height:30px;background:green"></div></div>`;
 root.innerHTML=html('x1 x2 x3 x4 x5');const reference=await pixels();root.innerHTML=html('c1 c2 c3 c4 c5');expect(same(await pixels(),reference),'class collision');
});
// One resource behind many boxes is not multiplied in advance. Chromium shares it in
// the output; an engine that repeats it must stop at the output limit.
for(const [name,count,size] of [['shared-background',20,600_000],['shared-background-many',130,600_000],['shared-background-runaway',30,10_000_000]])await check(name,async()=>{
 const bytes=new Uint8Array(await png.arrayBuffer()),padded=new Uint8Array(size);padded.set(bytes);
 const style=css('.i{height:2px;background:url(/shared.png)}');
 try{root.innerHTML='<div class="i"></div>'.repeat(count);let code,red=0;
  try{const {data}=await pixels({resources:{resolve:async()=>new Blob([padded],{type:'image/png'})}});for(let i=0;i<data.length;i+=4)if(data[i]>200&&data[i+1]<60)red++;}catch(e){code=e.code??e.message;}
  const shared=/Chrome\//.test(navigator.userAgent);
  if(name!=='shared-background'&&!shared)expect(code==='OUTPUT_LIMIT',`unexpected ${code}`);
  else expect(!code&&red===count*2*root.clientWidth,`unexpected ${code} ${red}`);
 }finally{style.remove();}
});
for(const [name,style,ok] of [['translate','transform:translate(10px,5px)',true],['translate-z','transform:translateZ(0)',true],['half-turn','transform:rotate(180deg)',true],['half-turn-property','rotate:180deg',true],['mirror-property','scale:-1 1',true],['full-turn-property','rotate:360deg',true],['inline','display:inline;transform:scale(.5)',true],['contents','display:contents;scale:.5',true],['scale','transform:scale(.5)',false],['rotate','transform:rotate(10deg)',false],['rotate-property','rotate:10deg',false],['perspective','transform:perspective(200px) translateZ(100px)',false],['zoom','zoom:1.5',false]])await check('ancestor-'+name,async()=>{
 const parent=document.createElement('div');root.before(parent);
 try{root.innerHTML='<div style="display:flex"><i style="width:100px;height:20px;background:red"></i><i style="width:100px;height:20px;background:blue"></i></div>';
  const reference=await pixels();parent.append(root);parent.style.cssText=style;
  let code,actual;try{actual=await pixels();}catch(e){code=e.code;}expect(ok?!code&&same(actual,reference):code==='UNSUPPORTED_CONTENT',`unexpected ${code}`);
 }finally{parent.replaceWith(root);}
});
await check('shadow-host-scale',async()=>{
 const host=document.createElement('div');host.style.transform='scale(.5)';document.body.append(host);const target=document.createElement('div');target.style.width='200px';target.textContent='A';host.attachShadow({mode:'open'}).append(target);
 try{let code;try{(await capture(target)).dispose();}catch(e){code=e.code;}expect(code==='UNSUPPORTED_CONTENT',`unexpected ${code}`);}finally{host.remove();}
});
for(const [name,rule,hidden] of [['attribute','[id="hidden-account"]','<div id="hidden-account">x</div>'],['no-box','#hidden-account','<div id="hidden-account" style="display:none">x</div>y'],['self-no-box','#hidden-account','y</div><div class="omit hidden-account" id="hidden-account" title="hidden-account" style="display:none">x']])await check('excluded-scrollbar-'+name,async()=>{
 const style=css(`.shown::-webkit-scrollbar,${rule}::-webkit-scrollbar{width:8px}`);
 try{root.innerHTML=`<div class="omit" style="overflow:auto">${hidden}</div><div class="shown" style="overflow:auto">ok</div>`;const {svg}=await pixels({exclude:['.omit']});expect(!svg.includes('hidden-account')&&svg.includes('.shown::-webkit-scrollbar'),'excluded identity in output');}finally{style.remove();}
});
await check('engine-class-scrollbar',async()=>{
 // The engine mistakes sheets of equal length and rule count for unchanged ones (0.0.4 candidate); keep this length unique.
 const style=css('.c77::-webkit-scrollbar{width:30px;height:30px} .x77::-webkit-scrollbar{width:30px;height:30px}'),html=name=>`<div class="${name}" style="overflow:scroll;height:80px;background:red"></div>`;
 try{root.innerHTML=html('x77');const reference=await pixels();root.innerHTML=html('c77');const actual=await pixels();expect(same(actual,reference),'pixel comparison');expect(actual.svg.includes('.comins-source-c77::-webkit-scrollbar')&&/class="[^"]*comins-source-c77/.test(actual.svg),'renamed rule');}finally{style.remove();}
});
await check('image-and-background-budget',async()=>{
 const url=URL.createObjectURL(png),bytes=new Uint8Array(16_000_000);bytes.set(new Uint8Array(await png.arrayBuffer()));
 try{root.innerHTML=`<img src="${url}">`.repeat(4)+`<div style="height:5px;background:url(${url})"></div>`;await Promise.all(Array.from(root.querySelectorAll('img'),img=>img.decode()));
  let code;try{await pixels({resources:{resolve:async()=>new Blob([bytes],{type:'image/png'})}});}catch(e){code=`${e.code}/${e.stage}`;}expect(code==='OUTPUT_LIMIT/prepare',`unexpected ${code}`);
 }finally{URL.revokeObjectURL(url);}
});
await check('ancestor-scale-property',async()=>{
 const parent=document.createElement('div');root.before(parent);parent.append(root);parent.style.scale='.5';
 try{root.textContent='A';let code;try{await pixels();}catch(e){code=e.code;}expect(code==='UNSUPPORTED_CONTENT',`unexpected ${code}`);}finally{parent.replaceWith(root);}
});

// Strings may contain escapes; the same text in real elements is the reference.
for(const [name,content,reference] of [['content-newline','"A\\A B"','A\nB'],['content-quote','"\\""','"'],['content-comment','"/* A */"','/* A */']])await check(name,async()=>{
 const style=css(`.gen::before{content:${content};white-space:pre;display:block}.ref{white-space:pre;display:block}`);
 try{root.innerHTML='<div class="gen"></div>';const actual=await pixels();root.innerHTML='<div><span class="ref"></span></div>';root.querySelector('.ref').textContent=reference;expect(same(actual,await pixels()),'pixel comparison');}finally{style.remove();}
});
await check('svg-limit-after-resources',async()=>{
 const {verifySvg}=await import('/dist/output/verify-svg.js');const data='data:image/png;base64,'+'A'.repeat(8_000_000);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" viewBox="0 0 1 1"><foreignObject width="1" height="1"><div xmlns="http://www.w3.org/1999/xhtml">'+'<img src="u"/>'.repeat(5)+'</div></foreignObject></svg>';
 let code;try{verifySvg(svg,document,new Map([['u',data]]),new Set([data]),[]);}catch(e){code=`${e.code}/${e.stage}`;}expect(code==='OUTPUT_LIMIT/capture',`unexpected ${code}`);
});
await check('scroll-with-contents-child',async()=>{
 document.body.style.height='5000px';
 try{root.innerHTML='<div style="display:contents"><p style="margin:0">A</p></div><div style="height:10px;background:url(/late.png)"></div>';
  const {svg}=await pixels({resources:{resolve:async()=>{scrollBy(0,37);return png;}}});expect(svg.length>0,'capture');
 }finally{scrollTo(0,0);document.body.style.height='';}
});
await check('engine-class-rename-collision',async()=>{
 const style=css('.c77::-webkit-scrollbar{width:8px}  .comins-source-c77::-webkit-scrollbar{width:30px}'),html=(a,b)=>`<div class="${a}" style="overflow:scroll;height:40px;background:red"></div><div class="${b}" style="overflow:scroll;height:40px;background:blue"></div>`;
 try{root.innerHTML=html('c77','comins-source-c77');const actual=await pixels();expect(actual.svg.includes('comins-source2-c77'),'renamed with a free prefix');
  style.textContent='.x77::-webkit-scrollbar{width:8px}  .comins-source-c77::-webkit-scrollbar{width:30px}';root.innerHTML=html('x77','comins-source-c77');expect(same(actual,await pixels()),'pixel comparison');}finally{style.remove();}
});
await check('engine-class-unrelated-attribute-scrollbar',async()=>{
 const style=css('[class~="other"]::-webkit-scrollbar{width:24px}');
 try{root.innerHTML='<div class="c77">a</div><div class="other" style="overflow:scroll;height:40px"></div>';const {svg}=await pixels();expect(svg.includes('[data-comins-class~="other"]')&&svg.includes('data-comins-class="other"'),'kept rule');}finally{style.remove();}
});
await check('engine-class-unrelated-attribute-ancestor',async()=>{
 const style=css('[class~="other"]::-webkit-scrollbar{width:24px}');
 try{root.innerHTML='<div class="c77"><div class="other" style="overflow:scroll;height:40px"></div></div>';const actual=await pixels();root.firstChild.className='x77';expect(same(actual,await pixels()),'pixel comparison');}finally{style.remove();}
});
await check('engine-class-rename-hidden-element',async()=>{
 const style=css('.c77::-webkit-scrollbar{width:8px}');
 try{root.innerHTML='<div class="c77" style="overflow:scroll;height:40px"></div><div class="comins-source-c77" style="display:none"></div>';
  expect((await pixels()).svg.includes('comins-source2-c77'),'free prefix');}finally{style.remove();}
});
for(const [name,selector] of [['new-match','.ok::-webkit-scrollbar, [class~="comins-source-c77"]::-webkit-scrollbar'],['namespace','[*|class~="c77"]::-webkit-scrollbar'],['hidden-sibling','[class~="c78"] + .c77::-webkit-scrollbar']])await check('engine-class-attribute-'+name,async()=>{
 const style=css(selector+'{width:24px}');
 try{root.innerHTML='<div class="ok" style="overflow:scroll;height:40px"></div><div class="c78" style="display:none"></div><div class="c77" style="overflow:scroll;height:40px"></div>';
  let code;try{await pixels();}catch(e){code=`${e.code}/${e.stage}`;}expect(code==='UNSUPPORTED_CONTENT/capture',`unexpected ${code}`);}finally{style.remove();}
});
await check('excluded-hidden-list-value',async()=>{
 root.innerHTML='<ol><li class="omit" style="display:none" value="98765">x</li><li>a</li></ol>';expect(!(await pixels({exclude:['.omit']})).svg.includes('98765'),'excluded value in output');
});
await check('nested-exclusions',async()=>{
 let html='x';for(let i=0;i<400;i++)html=`<div class="omit deep" style="overflow:hidden">${html}</div>`;root.innerHTML=html+'<p>ok</p>';expect(!(await pixels({exclude:['.omit','.deep']})).svg.includes('>x<'),'excluded text');
});
await check('ancestor-diagonal-half-turn',async()=>{
 const parent=document.createElement('div');root.before(parent);parent.append(root);
 try{for(const [turn,wanted] of [['1 1 0 180deg','UNSUPPORTED_CONTENT'],['x 180deg',undefined],['180deg',undefined]]){parent.style.rotate=turn;root.style.cssText='width:100px;height:100px';root.innerHTML='<div style="width:80px;height:20px">A</div>';
  let code;try{await pixels();}catch(e){code=e.code;}expect(code===wanted,`${turn} ${code}`);}}finally{parent.replaceWith(root);}
});
for(const [name,selector] of [['other-compound','.box[class*="source"]'],['other-tag','.wrap > section[class*="source"]'],['other-name','.box, .comins-source-c5'],['created-name-other-tag','.box, p.comins-source-c7']])await check('engine-class-unchanged-'+name,async()=>{
 const style=css(selector.split(', ').map(part=>part+'::-webkit-scrollbar').join(', ')+'{width:24px}'),html=name=>`<div class="wrap"><div class="${name}">a</div><section class="box source" style="overflow:scroll;height:40px"></section></div>`;
 try{root.innerHTML=html('c7');const actual=await pixels();root.innerHTML=html('x7');expect(same(actual,await pixels()),'pixel comparison');}finally{style.remove();}
});
for(const [name,selector] of [['same-compound','.box[class*="source"]'],['ancestor','.wrap[class*="source"] > .box'],['function',':is(.box[class*="source"])'],['not',':not(div[class~="c7"])'],['has','.wrap:has(div[class~="c7"])'],['non-breaking-space','.foo\u00a0bar[class~="c9"]']])await check('engine-class-changed-'+name,async()=>{
 const style=css(`.ok::-webkit-scrollbar, ${selector}::-webkit-scrollbar{width:24px}`);
 try{root.innerHTML='<div class="ok" style="overflow:scroll;height:40px"></div><div class="wrap c8"><div class="box c7" style="overflow:scroll;height:40px"></div><div class="foo\u00a0bar c9" style="overflow:scroll;height:40px"></div></div>';let code;try{await pixels();}catch(e){code=`${e.code}/${e.stage}`;}expect(code==='UNSUPPORTED_CONTENT/capture',`unexpected ${code}`);}finally{style.remove();}
});
// WebKit draws an SVG image on a canvas with vertical shadow offsets reversed.
const red=(canvas,x,y)=>{const k=canvas.width/200,[r,g,b]=canvas.getContext('2d').getImageData(Math.floor(x*k),Math.floor(y*k),1,1).data;return r>200&&g<120&&b<120;};
for(const [name,style,at,not] of [['down','box-shadow:0 20px 0 red',[100,160],[100,40]],['up','box-shadow:0 -20px 0 red',[100,40],[100,160]],['left','box-shadow:-20px 0 0 red',[40,100],[160,100]],['inset','box-shadow:inset 0 14px 0 red',[100,57],[100,143]],['text','background:none;font:100px/100px Arial;text-shadow:0 -60px 0 red',[56,40],[56,175]],['drop-shadow','filter:drop-shadow(0 20px 0 red)',[100,160],[100,40]]])await check('shadow-'+name,async()=>{
 root.innerHTML=`<div style="width:200px;height:200px;background:#fff"><div style="position:relative;left:50px;top:50px;width:100px;height:100px;background:#00f;color:#00f;${style}">${name==='text'?'<b>I</b>'.replace('I','\u2588'):''}</div></div>`;
 const shot=await capture(root.firstChild);
 try{
  for(const size of [undefined,{kind:'scale',value:.5},{kind:'scale',value:2}]){
   const canvas=(await shot.toCanvas(size&&{size})).value;
   expect(red(canvas,...at)&&!red(canvas,...not),`direction at ${size?.value??1}`);
  }
  // The same points inside a crop that starts 10px in and is 180px wide.
  for(const value of [.5,1,2]){
   const canvas=(await shot.toCanvas({crop:{x:10,y:10,width:180,height:180},size:{kind:'scale',value}})).value,crop=([x,y])=>[(x-10)/.9,(y-10)/.9];
   expect(red(canvas,...crop(at))&&!red(canvas,...crop(not)),`direction in crop at ${value}`);
  }
  for(const format of ['png','jpeg']){
   const bitmap=await createImageBitmap((await shot.toBlob({format,background:'#fff'})).value),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
   expect(red(canvas,...at)&&!red(canvas,...not),`direction in ${format}`);
  }
 }finally{shot.dispose();}
});
// Compares every element's box in the output with the source, relative to the captured root.
const sameBoxes=async(html,selector)=>{
 root.innerHTML=html;const target=root.firstChild,boxes=(base,list)=>[...list].map(e=>{const a=e.getBoundingClientRect(),b=base.getBoundingClientRect();if(getComputedStyle(e).display==='contents')return [0,0,0,0]; // No box.
  return [a.x-b.x,a.y-b.y,a.width,a.height];});
 const before=boxes(target,target.querySelectorAll(selector));expect(before.length,'no boxes');
 const shot=await capture(target),frame=document.createElement('iframe');frame.width=frame.height=600;
 try{
  const svg=(await shot.toSvg()).value;await new Promise(done=>{frame.onload=done;frame.srcdoc='<!doctype html><body style="margin:0">'+svg;document.body.append(frame);});
  const doc=frame.contentDocument,after=boxes(doc.querySelector('svg'),doc.querySelectorAll(`foreignObject :is(${selector})`)).slice(-before.length); // The engine and the root add outer boxes.
  expect(after.length===before.length&&after.every((box,i)=>box.every((v,j)=>Math.abs(v-before[i][j])<=.51)),`${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
 }finally{shot.dispose();frame.remove();}
};
const frame=html=>`<div style="width:300px;padding:20px;background:#fff;font:16px/24px Arial">${html}</div>`;
for(const [name,table,caption] of [
 ['top','',''],['bottom','caption-side:bottom',''],['height','height:140px',''],['collapse','border-collapse:collapse',''],
 ['spaced','','margin:5px 0 7px;padding:3px;border:2px solid'],['border-box','','box-sizing:border-box;padding:6px;height:50px'],
 ['min-height','min-height:130px',''],['vertical-min-width','writing-mode:vertical-lr;min-width:150px',''],
 ['content-box','box-sizing:content-box;padding:9px;border:3px solid',''],['vertical','writing-mode:vertical-rl',''],
])await check(`table-caption-${name}`,()=>sameBoxes(frame(`<table border="1" style="${table}"><caption style="${caption}">표</caption><tr><td>1</td><td rowspan="2">2</td></tr><tr><td>3</td></tr></table>`),'table,caption,tr,td'));
for(const [name,html] of [
 ['inline','글 <table style="display:inline-table"><caption>표</caption><tr><td>1</td></tr></table> 뒤'],
 ['nested','<table><caption>밖</caption><tr><td><table><caption>안</caption><tr><td>1</td></tr></table></td></tr></table>'],
 ['multiple','<table style="height:200px"><caption style="margin:16px 0">가</caption><caption style="margin:16px 0">나</caption><tr><td>1</td></tr></table>'],
 ['negative-margin','<table style="height:90px"><caption style="height:12px;margin-bottom:-24px">표</caption><tr><td>1</td></tr></table>'],
 ['contents','<div style="display:table;height:120px"><div style="display:contents"><p style="display:table-caption">표</p></div><div style="display:table-row"><div style="display:table-cell">1</div></div></div>'],
])await check(`table-caption-${name}`,()=>sameBoxes(frame(html),'table,caption,td,p,div'));
await check('table-caption-root',()=>sameBoxes('<table style="height:90px"><caption>표</caption><tr><td>1</td></tr></table>','caption,td'));
await check('table-caption-css',()=>sameBoxes(frame('<div style="display:table"><p style="display:table-caption">표</p><div style="display:table-row"><div style="display:table-cell">1</div></div></div>'),'div,p'));
for(const [name,html] of [
 ['block','<p>위</p><div style="container-type:inline-size"><p>안</p></div><p>아래</p>'],
 ['list-item','<ul><li style="container-type:inline-size"><p>안</p></li><li>둘</li></ul>'],
 ['size','<p>위</p><div style="container-type:size;height:60px"><p>안</p></div><p>아래</p>'],
 ['list-item-float','<div style="float:left;width:60px;height:60px"></div><ul style="margin:0;padding-left:20px"><li style="container-type:inline-size;width:100px">글</li></ul>'],
 ['list-item-inner-float','<ul><li style="container-type:inline-size"><div style="float:left;width:40px;height:60px">가</div>글</li><li>둘</li></ul>'],
 ['flex','<p>위</p><div style="container-type:inline-size;display:flex"><p>안</p></div><p>아래</p>'],
 ['positioned','<div style="position:relative;height:90px"><div style="container-type:inline-size;margin:10px"><p style="position:absolute;top:4px;right:6px;margin:0">안</p>글</div></div>'],
])await check(`container-type-${name}`,()=>sameBoxes(frame(html),'p,div,ul,li'));
await check('container-type-scrollbar-style-condition',async()=>{
 const style=css('.ctp{container-type:inline-size;overflow:auto;height:40px}.ctp:not([style])::-webkit-scrollbar{width:20px}');
 try{root.innerHTML=frame('<div class="ctp"><p>안</p></div>');const shot=await capture(root.firstChild);
  try{const parsed=new DOMParser().parseFromString((await shot.toSvg()).value,'image/svg+xml');expect(parsed.querySelector('.ctp:not([style])'),'scroll container gained a style attribute');}finally{shot.dispose();}}finally{style.remove();}
});
await check('three-dimensional-border-color',async()=>{
 // Direct SVG images show how this browser paints each border; the capture must match the source declaration.
 // Outer and inner halves of all four sides.
 const samples=context=>[[20,1],[20,3],[20,10],[20,8],[1,6],[3,6],[38,6],[36,6]].map(([x,y])=>[...context.getImageData(x,y,1,1).data].join()).join(' ');
 const pixel=async html=>{const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><foreignObject width="40" height="20"><div xmlns="http://www.w3.org/1999/xhtml">${html}</div></foreignObject></svg>`);await image.decode();const canvas=document.createElement('canvas');canvas.width=40;canvas.height=20;const context=canvas.getContext('2d');context.drawImage(image,0,0);return samples(context);};
 for(const [style,color] of ['inset','outset','groove','ridge'].flatMap(style=>[[style,''],[style,'#36c']])){
  const css=`height:12px;box-sizing:border-box;color:#a22;border:4px ${style} ${color}`,expected=await pixel(`<div style="${css}"></div>`);
  root.innerHTML=`<div style="width:40px;height:20px"><div style="${css}"></div></div>`;const shot=await capture(root.firstChild);
  try{const got=samples((await shot.toCanvas()).value.getContext('2d'));expect(got===expected,`${style} ${color}: ${got} vs ${expected}`);}finally{shot.dispose();}
 }
 const rule='<hr style="margin:0;width:40px;box-sizing:border-box;height:12px;border-width:4px"/>',expected=await pixel(rule);root.innerHTML=`<div style="width:40px;height:20px">${rule}</div>`;const shot=await capture(root.firstChild);
 try{const got=samples((await shot.toCanvas()).value.getContext('2d'));expect(got===expected,`hr: ${got} vs ${expected}`);}finally{shot.dispose();}
});
const shadowed=text=>`<div style="width:200px;height:200px;background:#fff"><div style="position:relative;left:50px;top:50px;width:100px;height:100px;background:#00f;box-shadow:0 20px 0 red">${text}</div></div>`;
await check('shadow-text-mentions-filter',async()=>{
 root.innerHTML=shadowed('drop-shadow(0 0 0 red)');const shot=await capture(root.firstChild);
 try{expect(red((await shot.toCanvas()).value,100,160),'direction');}finally{shot.dispose();}
});
await check('shadow-generated',async()=>{
 const style=css('.sg::before{content:"";position:absolute;left:0;top:0;width:100px;height:100px;background:#00f;box-shadow:0 20px 0 red}');
 try{root.innerHTML='<div style="width:200px;height:200px;background:#fff"><div class="sg" style="position:relative;left:50px;top:50px;width:100px;height:100px"></div></div>';const shot=await capture(root.firstChild);
  try{expect(red((await shot.toCanvas()).value,100,160),'direction');}finally{shot.dispose();}}finally{style.remove();}
});
await check('shadow-bitmap-ownership',async()=>{
 // Only browsers that reverse shadows take the ImageBitmap path.
 const original=window.createImageBitmap,open=new Set();let calls=0,mode='',controller;
 window.createImageBitmap=async(...args)=>{calls++;if(mode==='fail')throw new DOMException('x','InvalidStateError');const bitmap=await original.apply(window,args),close=bitmap.close.bind(bitmap);open.add(bitmap);bitmap.close=()=>{open.delete(bitmap);close();};if(mode==='abort')controller.abort();return bitmap;};
 try{
  root.innerHTML=shadowed('');const shot=await capture(root.firstChild);
  try{
   for(const value of [.5,1,2])await shot.toCanvas({size:{kind:'scale',value}});
   expect(open.size===0,'bitmap retained');
   if(calls){
    expect(calls===3,`${calls} bitmaps`);
    mode='fail';let code;try{await shot.toCanvas();}catch(e){code=`${e.code}/${e.stage}`;}expect(code==='ENGINE_FAILED/output',`failure ${code}`);
    mode='abort';controller=new AbortController();code='';try{await shot.toCanvas({signal:controller.signal});}catch(e){code=e.code;}await new Promise(r=>setTimeout(r,50));expect(code==='ABORTED'&&open.size===0,`abort ${code} ${open.size}`);
   }
  }finally{shot.dispose();}
  root.innerHTML='<div style="width:50px;height:50px;background:red">box-shadow: 0 0 0 red</div>';calls=0;mode='';const plain=await capture(root.firstChild);try{await plain.toCanvas();expect(calls===0,'capture without a shadow took the bitmap path');}finally{plain.dispose();}
 }finally{window.createImageBitmap=original;}
});
await check('engine-class-attribute-scrollbar',async()=>{
 const style=css('[class~="c77"]::-webkit-scrollbar{width:24px}');
 try{root.innerHTML='<div class="c77" style="overflow:scroll;height:40px"></div>';let code;try{await pixels();}catch(e){code=`${e.code}/${e.stage}`;}expect(code==='UNSUPPORTED_CONTENT/capture',`unexpected ${code}`);}finally{style.remove();}
});
await check('excluded-nested-scrollbar-rule',async()=>{
 const style=css('.shown, .shown::-webkit-scrollbar{width:8px; & #hidden-account{color:red}}');
 try{root.innerHTML='<div class="omit" style="overflow:auto"><div id="hidden-account">x</div></div><div class="shown" style="overflow:auto">ok</div>';
  let code,svg='';try{({svg}=await pixels({exclude:['.omit']}));}catch(e){code=e.code;}expect(code==='UNSUPPORTED_CONTENT'||code===undefined&&!svg.includes('hidden-account'),`leak ${code}`);
 }finally{style.remove();}
});
await check('disguised-image-bytes',async()=>{
 const gif=Uint8Array.from(atob('R0lGODlhAQABAIAAAP8AAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw=='),c=>c.charCodeAt(0));
 root.innerHTML='<div style="height:10px;background:url(/g.png)"></div>';let code;try{await pixels({resources:{resolve:async()=>new Blob([gif],{type:'image/png'})}});}catch(e){code=`${e.code}/${e.stage}`;}expect(code==='RESOURCE_UNVERIFIABLE/prepare',`unexpected ${code}`);
});
await check('whitespace-only-text-font',async()=>{
 const style=css(`@font-face{font-family:SpaceFace;src:url("${fontData}");unicode-range:U+0020}`),box='<i style="display:inline-block;width:20px;height:20px;background:blue"></i>';
 try{for(const [html,wanted] of [[`<pre style="font:40px SpaceFace,serif;margin:0">   ${box}</pre>`,1],[`<p style="font:40px SpaceFace,serif;margin:0">${box} ${box}</p>`,1],[`<div style="font:40px SpaceFace,serif">\n  ${box}\n</div>`,0],[`<div style="font:40px SpaceFace,serif">${' <!---->'.repeat(20_001)}${box}</div>`,0]]){
   const urls=[];root.innerHTML=html;await pixels({resources:{resolve:async request=>{urls.push(request.url);return new Blob([font],{type:'font/ttf'});}}});
   expect(urls.length===wanted,`font requests ${urls.length} for ${html.slice(0,24)}`);
  }}finally{style.remove();}
});
await check('preserved-line-break-font',async()=>{
 const style=css(`@font-face{font-family:BreakFace;src:url("${fontData}")}`);
 try{for(const [space,wanted] of [['pre',1],['normal',0]]){let count=0;root.innerHTML=`<div style="font:40px BreakFace,serif;white-space:${space}">\n</div><div style="height:9px;background:red"></div>`;
  await pixels({resources:{resolve:async()=>{count++;return new Blob([font],{type:'font/ttf'});}}});expect(count===wanted,`${space} ${count}`);}}finally{style.remove();}
});
await check('carriage-return-text',async()=>{
 for(const tag of ['p','pre']){const p=document.createElement(tag);p.textContent='Hello\r\nWorld';root.replaceChildren(p);const actual=await pixels();p.textContent='Hello\nWorld';expect(same(actual,await pixels()),'pixel comparison '+tag);}
});
const inactive=matchMedia('(prefers-color-scheme:dark)').matches?'light':'dark';
for(const [name,rule] of [['scrollbar-active-media','@media screen{.sb::-webkit-scrollbar{width:20px;height:20px}}'],['scrollbar-inactive-media',`@media (prefers-color-scheme:${inactive}){.sb::-webkit-scrollbar{width:40px;height:40px}}`],['scrollbar-unrelated-utility','.\\[\\&\\:\\:-webkit-scrollbar\\]\\:w-2::-webkit-scrollbar{width:40px}']])await check(name,async()=>{
 const html='<div class="sb" style="width:100px;height:60px;overflow:scroll;background:red"></div>',plain=name==='scrollbar-active-media'?'.sb::-webkit-scrollbar{width:20px;height:20px}':'';
 let style=css(plain);let reference;try{root.innerHTML=html;reference=await pixels();}finally{style.remove();}
 style=css(rule);try{root.innerHTML=html;expect(same(await pixels(),reference),'pixel comparison');}finally{style.remove();}
});
await check('excluded-scrollbar-identity',async()=>{
 const style=css('#hidden-account::-webkit-scrollbar{width:8px}.shown::-webkit-scrollbar{width:9px}');
 try{root.innerHTML='<div class="omit" style="overflow:auto"><div id="hidden-account" style="overflow:auto">x</div></div><div class="shown" style="overflow:auto">ok</div>';
  const {svg}=await pixels({exclude:['.omit']});expect(!svg.includes('hidden-account'),'excluded identity in output');expect(svg.includes('.shown::-webkit-scrollbar'),'visible rule missing');
 }finally{style.remove();}
});
await check('excluded-scrollbar-mixed-selector',async()=>{
 const style=css(':is(.shown,#hidden-account)::-webkit-scrollbar{width:8px}');
 try{root.innerHTML='<div class="omit" style="overflow:auto"><div id="hidden-account">x</div></div><div class="shown" style="overflow:auto">ok</div>';
  let code;try{await pixels({exclude:['.omit']});}catch(e){code=e.code;}expect(code==='UNSUPPORTED_CONTENT',`unexpected ${code}`);
 }finally{style.remove();}
});
await check('relative-import-font',async()=>{
 const link=document.createElement('link');link.rel='stylesheet';link.href='/test/browser/real-page-import/main.css';await new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=reject;document.head.append(link);});
 try{const urls=[];root.innerHTML='<p style="font-family:ImportedFace">A</p>';
  await pixels({resources:{resolve:async request=>{urls.push(request.url);return new Blob([font],{type:'font/ttf'});}}});
  expect(urls.length===1&&urls[0]===new URL('/test/browser/real-page-import/nested/face.ttf',location.href).href,'font base URL');
 }finally{link.remove();}
});
await check('font-size-adjust',async()=>{
 const html='<p style="margin:0;font-family:Metric;font-size:20px;line-height:60px">AAAA</p>';let actual,style=css(`@font-face{font-family:Metric;src:url("${fontData}");size-adjust:200%}`);
 const options={resources:{resolve:async()=>new Blob([font],{type:'font/ttf'})}};
 try{root.innerHTML=html;await document.fonts.load('20px Metric','A');actual=await pixels(options);}finally{style.remove();}
 style=css(`@font-face{font-family:Metric;src:url("${fontData}")}`);
 try{root.innerHTML=html.replace('font-size:20px','font-size:40px');await document.fonts.load('40px Metric','A');expect(same(actual,await pixels(options)),'pixel comparison');}finally{style.remove();}
});
await check('list-item-value',async()=>{
 const html=(a,b)=>`<ol style="margin:0;padding-left:60px;font:20px monospace"><li>a</li></ol><ol start="${a}" style="margin:0;padding-left:60px;font:20px monospace"><li${b}>b</li></ol>`;
 root.innerHTML=html(77,'');const reference=await pixels();for(const value of ['77','+77',' 77 ']){root.innerHTML=html(2,` value="${value}"`);expect(same(await pixels(),reference),'pixel comparison '+value);}
});
await check('scroll-during-resources',async()=>{
 const spacer=document.createElement('div');spacer.style.height='5000px';document.body.append(spacer);const y=scrollY;
 try{root.innerHTML='<p>A</p><div style="height:9px;background:url(/late.png)"></div>';let moved;
  await pixels({resources:{resolve:async()=>{scrollTo(0,y+37);moved=scrollY!==y;return png;}}});expect(moved,'page did not scroll');
 }finally{scrollTo(0,y);spacer.remove();}
});
await check('moved-child-during-resources',async()=>{
 root.innerHTML='<p>A</p><div style="height:9px;background:url(/late.png)"></div>';root.style.paddingTop='1px';let code;const style=css('');
 try{await pixels({resources:{resolve:async()=>{style.textContent='#fixture>p{position:relative;left:3px}';return png;}}});}catch(e){code=e.code;}finally{style.remove();}
 expect(code==='SOURCE_CHANGED',`unexpected ${code}`);
});
await check('background-clip-text-resize',async()=>{
 const html=style=>`<h1 style="margin:0;font:40px monospace;${style}">AAAA</h1>`;
 const ink=async()=>{const shot=await capture(root);try{const svg=(await shot.toSvg({size:{kind:'css',width:root.clientWidth/2,height:root.clientHeight/2},fit:'contain'})).value,image=new Image();image.src='data:image/svg+xml,'+encodeURIComponent(svg);await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const x=c.getContext('2d');x.drawImage(image,0,0);return x.getImageData(0,0,c.width,c.height).data.filter((v,i)=>i%4===0&&v>120).length-x.getImageData(0,0,c.width,c.height).data.filter((v,i)=>i%4===1&&v>120).length;}finally{shot.dispose();}};
 root.innerHTML=html('color:red');const reference=await ink();root.innerHTML=html('background:linear-gradient(red,red);-webkit-background-clip:text;background-clip:text;color:transparent');const actual=await ink();
 expect(reference>50&&Math.abs(actual-reference)<reference*.2,`ink ${actual} of ${reference}`);
 root.innerHTML=`<div style="background:linear-gradient(red,red);-webkit-background-clip:text;background-clip:text;color:transparent">${html('')}</div>`;const nested=await ink();
 expect(Math.abs(nested-reference)<reference*.2,`nested ink ${nested} of ${reference}`);
});
results.status=Object.values(results).every(v=>v==='passed')?'passed':'failed';
output.textContent=JSON.stringify(results);
