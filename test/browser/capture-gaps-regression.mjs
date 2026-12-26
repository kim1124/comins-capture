import {capture} from '/dist/index.js';
import {fontData} from '/font-fixture.mjs';
const root=document.querySelector('#fixture'),rules=document.querySelector('#rules'),output=document.querySelector('#results');
/** Safari slows the timers of a hidden page more and more, so messages take their place there. */
const pause=()=>new Promise(done=>{if(!document.hidden)return setTimeout(done,20);const {port1,port2}=new MessageChannel();port1.onmessage=()=>{port1.close();done();};port2.postMessage(0);});
/** Waits for a state instead of a fixed time, because a busy computer can take longer. */
async function until(ready,message,limit=10_000){for(const end=performance.now()+limit;!ready();await pause())if(performance.now()>end)throw Error(`timed out: ${message}`);}
/** Waits until the browser has decided whether it renders the contents of content-visibility:auto. A hidden page may never decide. */
const skipped=new WeakMap();document.addEventListener('contentvisibilityautostatechange',event=>skipped.set(event.target,event.skipped),true);
const rendered=(wanted=true)=>until(()=>[...root.querySelectorAll('[style*="content-visibility"]')].every(element=>skipped.get(element)===!wanted),`content-visibility in a ${document.visibilityState} page`,document.hidden?1_000:10_000);
const results={},expect=(value,message)=>{if(!value)throw Error(message);};
async function check(name,run){try{await run();results[name]='passed';}catch(e){results[name]=`failed ${e.code?`${e.code}/${e.stage}`:e.message}`;}finally{root.innerHTML='';root.removeAttribute('style');rules.textContent='';}}
async function shoot(options,raster){
 const shot=await capture(root,options);
 try{
  const canvas=(await shot.toCanvas(raster)).value,{width,height}=canvas;
  return {svg:(await shot.toSvg()).value,width,height,data:canvas.getContext('2d').getImageData(0,0,width,height).data};
 }finally{shot.dispose();}
}
async function code(run){try{await run();return 'none';}catch(e){return e.code??e.message;}}
/** Pixels that differ by more than `tolerance` in rows below `rows`. */
function different(a,b,tolerance=2,rows=Infinity){
 expect(a.width===b.width&&(rows<Infinity||a.height===b.height),`size ${a.width}x${a.height} ${b.width}x${b.height}`);let count=0;
 for(let i=0;i<Math.min(a.data.length,b.data.length,rows*a.width*4);i+=4)if([0,1,2,3].some(k=>Math.abs(a.data[i+k]-b.data[i+k])>tolerance))count++;
 return count;
}
async function same(html,reference,tolerance=2,css='',referenceCss=''){
 rules.textContent=css;root.innerHTML=html;if(html.includes('content-visibility'))await rendered();const before=root.outerHTML,actual=await shoot();
 expect(root.outerHTML===before,'source changed');
 rules.textContent=referenceCss;root.innerHTML=reference;const count=different(actual,await shoot(),tolerance);
 expect(count===0,`${count} pixels differ`);
}

// The engine once kept its "no generated content" answer for a stylesheet of the same length.
await check('replaced-css',async()=>{
 const text=svg=>/AB/.test(svg.replace(/<style[^]*?<\/style>/g,''));
 root.innerHTML='<div class="p">x</div>';
 for(const [css,wanted] of [['.p--before{content:"AB"}',false],['.p::before{content:"AB"}',true],['.p--before{content:"AB"}',false]]){
  rules.textContent=css;expect(text((await shoot()).svg)===wanted,`${css} generated text`);
 }
});

const scrollers='<div class="wrap x"><div class="box" style="overflow:scroll;width:100px;height:40px"><p style="height:90px">a</p></div></div>';
const bar=el=>el.offsetWidth-el.clientWidth;
async function scrollbar(options){
 const source=bar(root.querySelector('.box')),{svg}=await shoot(options);
 const frame=document.createElement('iframe'),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));frame.width=frame.height=300;
 try{await new Promise(done=>{frame.onload=done;frame.src=url;document.body.append(frame);});
  return [source,bar([...frame.contentDocument.querySelectorAll('*')].find(el=>/(?:^| )box(?: |$)/.test(el.getAttribute('class')??''))),svg];
 }finally{frame.remove();URL.revokeObjectURL(url);}
}
const wide='::-webkit-scrollbar{width:21px}';
for(const [name,css] of Object.entries({
 supports:`@supports (display:block){.box${wide}}`,'supports-false':`.box${wide}@supports (display:nothing){.box::-webkit-scrollbar{width:9px}}`,
 nested:`.wrap{& .box${wide}}`,'nested-implicit':`.wrap{.box${wide}}`,'nested-child':`.wrap{> .box${wide}}`,'nested-self':`.box{&${wide}}`,'nested-reversed':`.box{.wrap &${wide}}`,
 'nested-list':`.none,.wrap{.no,& .box${wide}}`,'nested-type':`.box{&div${wide}}`,'nested-deep':`.wrap{&.x{& .box{&${wide}}}}`,
 'nested-media':`.wrap{@media all{@supports (display:block){& .box${wide}}}}`,'nested-at-rule-declarations':`.box::-webkit-scrollbar{width:9px;@media all{width:21px}}`,
 'nested-in-scrollbar':`.box::-webkit-scrollbar{width:21px;.x &{width:9px}}`,'nested-specificity':`.wrap{& .box${wide}}.box::-webkit-scrollbar{width:9px}`,
 repeated:`.box${wide}.box::-webkit-scrollbar{width:9px}.box${wide}`,
 'class-equal':`[class="box"]${wide}`,'class-end':`[class$="ox"]${wide}`,'class-not':`:not([class="other"])${wide}`,'class-parent':`[class="wrap x"] > [class]${wide}`,
}))await check('scrollbar-'+name,async()=>{
 rules.textContent=css;root.innerHTML=scrollers;const [source,copy,svg]=await scrollbar();
 expect(source===copy,`source ${source} output ${copy}`);
 expect(svg.includes('data-comins-class=')===name.startsWith('class-'),'class copy');
});
await check('scrollbar-nested-excluded',async()=>{
 root.innerHTML=scrollers+'<div class="secret" style="display:flow-root">s</div>';const options={exclude:['.secret']};
 rules.textContent=`.wrap{& .box${wide}}`;const [source,copy]=await scrollbar(options);expect(source===copy,`source ${source} output ${copy}`);
 rules.textContent=`.secret{& + .none,.wrap &::-webkit-scrollbar{width:9px}}.box:not(:hover){.secret &,&${wide}}`;expect(await code(()=>shoot(options))==='UNSUPPORTED_CONTENT','private name kept');
 rules.textContent=`[class="box"]${wide}`;const {svg}=await shoot(options);expect(!svg.includes('secret'),'private class in output');
});

await check('generated-3d-border',async()=>{
 for(const style of ['inset','outset','groove','ridge'])await same('<div class="p"></div>',`<div><i style="display:block;box-sizing:border-box;width:60px;height:40px;color:#08f;border:8px ${style}"></i></div>`,2,
  `.p::before{content:"";display:block;box-sizing:border-box;width:60px;height:40px;color:#08f;border:8px ${style}}`);
});

// The engine once looked for generated content in the first 1,000 rules only.
await check('many-rules',async()=>{
 const style=document.createElement('style');document.head.append(style);
 try{for(let i=0;i<1000;i++)style.sheet.insertRule(`.f${i}{color:red}`,i);style.sheet.insertRule('.p::before{content:"AB"}',1000);
  root.innerHTML='<div class="p">x</div>';expect(/AB/.test((await shoot()).svg.replace(/<style[^]*?<\/style>/g,'')),'generated text missing');
 }finally{style.remove();}
});
// The engine writes its own quotation marks when it handles generated content, which this page does not have.
await check('nested-quotes',async()=>{
 root.innerHTML='<p lang="en"><q>a <q>b</q></q></p>';expect(!/[\u201c\u201d]/.test((await shoot()).svg.replace(/<style[^]*?<\/style>/g,'')),'quotation marks replaced');
});
await check('ellipsis-selection',async()=>{
 for(const style of ['white-space:nowrap;text-overflow:ellipsis','display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1']){
  root.innerHTML=`<p style="width:60px;overflow:hidden;${style}">long long text here</p>`;const text=root.querySelector('p').firstChild;
  getSelection().setBaseAndExtent(text,9,text,2);expect(/…/.test((await shoot()).svg),'not shortened');
  expect(text.data==='long long text here'&&getSelection().toString()==='ng long'&&getSelection().anchorOffset===9,`selection "${getSelection()}"`);
 }
 getSelection().removeAllRanges();
});

// Plain boxes stand in for the shadows, so no reference depends on shadow painting.
const box=(style,inner='')=>`<div style="position:relative;width:200px;height:160px;background:#fff"><div style="position:absolute;left:50px;top:40px;width:100px;height:60px;background:#00f;${style}">${inner}</div>`;
const flat=(top,opacity=1)=>`<div style="position:relative;width:200px;height:160px;background:#fff"><div style="position:absolute;left:50px;top:40px;width:100px;height:80px;opacity:${opacity}"><div style="height:60px;background:#00f"></div><div style="height:20px;background:red"></div></div>`;
const drop='<i style="position:absolute;left:4px;top:4px;width:10px;height:10px;background:#0a0;filter:drop-shadow(0 12px 0 #f0f)"></i></div>',dropFlat='<i style="position:absolute;left:4px;top:4px;width:10px;height:10px;background:#0a0"></i><i style="position:absolute;left:4px;top:16px;width:10px;height:10px;background:#f0f"></i></div>';
await check('shadow-opacity',()=>same(box('opacity:.5;box-shadow:0 20px 0 red')+'</div>',flat(0,.5)+'</div>',3));
await check('shadow-opacity-child',()=>same(box('opacity:.5;background:none','<b style="display:block;height:60px;background:#00f;box-shadow:0 20px 0 red"></b>')+'</div>',flat(0,.5)+'</div>',3));
await check('shadow-with-drop-shadow',()=>same(box('box-shadow:0 20px 0 red')+drop,flat()+dropFlat));
// Safari keeps these colors as written, and ignores the transform that fits an uneven scale.
for(const color of ['blue','oklch(0.6 0.2 260)','color(srgb 0 0 1)'])await check(`shadow-with-drop-shadow-${color.split('(')[0]}`,()=>same(box(`background:${color};box-shadow:0 20px 0 red`)+drop,(flat()+dropFlat).replaceAll('#00f',color)));
for(const [width,height] of [[900,160],[200,640]])await check(`shadow-with-drop-shadow-${width}x${height}`,async()=>{
 const size={size:{kind:'pixels',width,height},fit:'stretch'};rules.textContent='';
 root.innerHTML=box('box-shadow:-10px 20px 0 red')+drop;const shot=await shoot({},size),at=(x,y)=>{const i=(Math.floor(y/160*shot.height)*shot.width+Math.floor(x/200*shot.width))*4;return Array.from(shot.data.slice(i,i+3)).join();};
 for(const [x,y,color] of [[100,110,'255,0,0'],[45,110,'255,0,0'],[45,50,'255,255,255'],[100,30,'255,255,255'],[100,125,'255,255,255'],[155,80,'255,255,255']])expect(at(x,y)===color,`${x},${y} ${at(x,y)}`);
});
await check('text-shadow-with-drop-shadow-900x160',async()=>{
 rules.textContent='';root.innerHTML='<div style="position:relative;width:200px;height:160px;background:#fff"><b style="position:absolute;left:0;top:0;font:bold 100px/100px Arial;color:#00f;text-shadow:60px 20px 0 red">I</b>'+drop;
 const shot=await shoot({},{size:{kind:'pixels',width:900,height:160},fit:'stretch'}),at=(x,y)=>{const i=(Math.floor(y/160*shot.height)*shot.width+Math.floor(x/200*shot.width))*4;return Array.from(shot.data.slice(i,i+3)).join();};
 expect(at(74,98)==='255,0,0'&&at(74,22)==='255,255,255',`${at(74,98)} ${at(74,22)}`);
});
await check('shadow-opacity-absolute-child',async()=>{
 // A filter here would move the absolute child, which belongs to the outer box.
 const html=shadow=>`<div style="position:relative;width:200px;height:160px;background:#fff"><div style="margin:40px 0 0 50px;width:100px;height:60px;opacity:.5;${shadow}"><b style="position:absolute;left:0;top:0;width:20px;height:20px;background:#0a0"></b></div></div>`;
 rules.textContent='';root.innerHTML=html('box-shadow:0 20px 0 red');const a=await shoot();expect(a.data[(10*(a.width/200)*a.width+10*(a.width/200))*4]<200,'absolute child moved');
});

// The first part of a source that needs several canvases must equal a source that fits one.
const bands=(height,width='200px')=>`<div style="width:${width};height:${height}px;background:#fa0">${Array.from({length:Math.floor(height/29)},(_,i)=>`<i style="position:absolute;left:0;top:${i*29+7}px;width:100%;height:6px;background:#08f"></i>`).join('')}${Array.from({length:30},(_,i)=>`<p style="position:absolute;left:${i*3}px;top:${i*131+3}px">Text ${i}</p>`).join('')}</div>`;
for(const scale of [.5,.37])await check(`long-source-${scale}`,async()=>{
 root.style.cssText='position:relative;width:200px';const size={size:{kind:'scale',value:scale}};
 root.innerHTML=bands(8000);const one=await shoot({},size);root.innerHTML=bands(9000);const parts=await shoot({},size);
 expect(parts.height===Math.round(9000*scale),`height ${parts.height}`);
 const count=different(parts,one,2,Math.floor(7900*scale));expect(count===0,`${count} pixels differ`);
});
await check('long-source-area',async()=>{
 root.style.width='6000px';root.innerHTML='<div style="height:6000px;background:linear-gradient(90deg,#f00 50%,#00f 50%)"></div>';
 const image=await shoot({},{size:{kind:'scale',value:.05}}),at=(x,y)=>[...image.data.slice((y*image.width+x)*4,(y*image.width+x)*4+4)].join();
 expect(image.width===300&&image.height===300,'size');
 for(let y=0;y<300;y++)expect(at(20,y)==='255,0,0,255'&&at(280,y)==='0,0,255,255',`row ${y}`);
 for(let x=0;x<300;x++)expect(at(x,150).endsWith(',255'),`column ${x}`);
});
await check('long-source-crop',async()=>{
 root.style.cssText='position:relative;width:200px';root.innerHTML=bands(9000)+'<div style="height:600px;background:#0a0"></div>';
 const image=await shoot({},{crop:{x:0,y:9000,width:200,height:600},size:{kind:'scale',value:.5}});
 expect(image.height===300&&image.data.every((v,i)=>Math.abs(v-[0,170,0,255][i%4])<3),'crop below the canvas limit');
});

const tile=document.createElement('canvas');tile.width=tile.height=8;const paint=tile.getContext('2d');paint.fillStyle='#0a0';paint.fillRect(0,0,8,8);const png=tile.toDataURL();
await check('data-image',async()=>{
 const plain='<div style="height:30px;background:#0a0"></div>',solid='<div style="height:30px;background:#0a0;width:30px"></div>';
 for(const url of [png,png.replace('image/png','IMAGE/PNG;charset=utf-8').replaceAll('+','%2B').replaceAll('=','%3D'),png+'#part']){
  await same(`<div style="height:30px;background:url('${url}')"></div>`,plain);
  root.innerHTML=`<img src="${url}" style="display:block;width:30px;height:30px">`;await root.firstChild.decode();const image=await shoot();
  root.innerHTML=solid;expect(different(image,await shoot())===0,'image pixels');
 }
 await same('<div class="p"></div>','<div style="height:8px"><i style="display:block;width:8px;height:8px;background:#0a0"></i></div>',2,`.p{height:8px}.p::before{content:url(${png});display:block;height:8px;line-height:0}`);
});
// Generated images keep their natural size next to text, in any box.
const wideTile=document.createElement('canvas');wideTile.width=40;wideTile.height=20;{const c=wideTile.getContext('2d');c.fillStyle='#0a0';c.fillRect(0,0,40,20);}
const picture=wideTile.toDataURL();
for(const [name,css] of Object.entries({inline:'','before-text':'content:url(U) " ab"',block:'display:block',sized:'display:block;width:60px;height:30px','inline-block':'display:inline-block',positioned:'position:absolute;right:0;top:0'}))await check('generated-image-'+name,async()=>{
 rules.textContent=`.p{position:relative;width:200px;background:#fff}.p::before{content:url(${picture});${css.replace('U',picture)}}`;root.innerHTML='<div class="p" style="height:40px">Text</div>';const loaded=new Image();loaded.src=picture;await loaded.decode();
 const {data,width}=await shoot(),scale=width/200;let left=1e9,top=1e9,right=-1,bottom=-1;
 for(let i=0;i<data.length;i+=4)if(data[i]<90&&data[i+1]>130&&data[i+2]<90){const x=i/4%width,y=Math.floor(i/4/width);left=Math.min(left,x);right=Math.max(right,x+1);top=Math.min(top,y);bottom=Math.max(bottom,y+1);}
 const found=[left,top,right-left,bottom-top].map(v=>v/scale),wanted=[name==='positioned'?160:0,0,40,20];
 expect(found.every((v,i)=>Math.abs(v-wanted[i])<=1),`${found} instead of ${wanted}`);
});
await check('data-font',async()=>{
 rules.textContent=`@font-face{font-family:Data;src:url("${fontData}")}#fixture{font-family:Data}`;await document.fonts.load('16px Data','A');root.textContent='A';
 expect((await shoot()).svg.includes(fontData),'font missing');
});
await check('data-rejected',async()=>{
 for(const url of [`data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>')}`,'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E','data:image/png;base64,@@@@',`data:image/jpeg;base64,${png.split(',')[1]}`]){
  root.innerHTML=`<div style="height:9px;background:url('${url}')"></div>`;const found=await code(()=>shoot());expect(found==='RESOURCE_UNVERIFIABLE',`${url.slice(0,30)} ${found}`);
 }
});
await check('data-resolver-first',async()=>{
 paint.fillStyle='#f0f';paint.fillRect(0,0,8,8);const other=await new Promise(done=>tile.toBlob(done));
 root.innerHTML=`<div style="height:30px;background:url('${png}')"></div>`;const image=await shoot({resources:{resolve:async()=>other}});
 expect([...image.data.slice(0,3)].join()==='255,0,255','resolver image');
});

await check('blocked-data-images',async()=>{
 const frame=document.createElement('iframe');
 try{
  const result=new Promise(done=>{globalThis.addEventListener('message',event=>done(event.data),{once:true});});
  frame.srcdoc=`<!doctype html><meta http-equiv="Content-Security-Policy" content="img-src 'self'"><div id="t" style="width:40px;height:40px;background:red">x</div><script type="module">import {capture} from '/dist/index.js';let r;try{const s=await capture(t);await s.toSvg();r='svg';await s.toCanvas();r='canvas';}catch(e){r+=' '+e.code+'/'+e.stage;}parent.postMessage(r,'*');<\/script>`;
  frame.width=frame.height=100;document.body.append(frame);const value=await result;expect(value==='svg UNSUPPORTED_ENVIRONMENT/output',value);
 }finally{frame.remove();}
});

for(const [name,margin] of [['visible',0],['offscreen',9000]])await check(`content-visibility-${name}`,async()=>{
 const html=style=>`<div style="background:#eee"><div style="${style}background:#cdf"><p style="margin:16px 0">Text</p></div><b>End</b></div>`;
 try{
  root.style.marginTop=`${margin}px`;root.innerHTML=html('content-visibility:auto;contain-intrinsic-size:100px 50px;');await rendered(!margin);const before=root.outerHTML,image=await shoot();
  expect(root.outerHTML===before,'source changed');
  root.innerHTML=html(`display:flow-root;${margin?'height:50px;':''}`);const count=different(image,await shoot());expect(count===0,`${count} pixels differ`);
 }finally{root.style.marginTop='';}
});
// Rules can match through elements that the clone does not have.
for(const [name,selector] of Object.entries({class:'.theme .box',type:'body .box',attribute:'[data-theme="dark"] .box',root:':root .box',scope:':scope .box','scope-text':'[data-text=":scope"] .box','class-attribute':'[class="theme"] .box',not:'body:not(.other) .box',has:'body:has(.box) .box','own-attribute':'[data-kind="x"]','wrapper-child':'.box:not(div#none .box)',vertical:'.theme .box'}))await check('scrollbar-outer-'+name,async()=>{
 const old=[document.body.className,document.body.dataset.theme];document.body.className='theme';document.body.dataset.theme='dark';document.body.dataset.text=':scope';
 try{
  const kind=name==='vertical'?wide.replace('{',':vertical{')+`.theme .box${wide}`:wide;
  // The narrow rule comes later but is less specific, so the wide one wins only with its own specificity.
  rules.textContent=`${selector}${kind}div${wide.replaceAll('21px','9px')}`;root.innerHTML=scrollers.replace('class="box"','class="box" data-kind="x"');const [source,copy]=await scrollbar();expect(source===21&&copy===21,`source ${source} output ${copy}`);
 }finally{document.body.className=old[0];delete document.body.dataset.text;if(old[1]===undefined)delete document.body.dataset.theme;else document.body.dataset.theme=old[1];}
});
for(const [name,[css,attributes]] of Object.entries({
 'escaped-id':[`.wrap #\\31 ${wide}`,'id="1"'],'escaped-simple':[`.md\\:w${wide}`,'data-x class="box md:w"'],'escaped-nested':[`#\\31 {.wrap &${wide}}`,'id="1"'],
 'top-level-nesting':[`& .box${wide}`,''],'long-list':[`.wrap .box::-webkit-scrollbar${',.unused-name .x::-webkit-scrollbar'.repeat(600)}{width:21px}`,'']}))await check('scrollbar-'+name,async()=>{
 rules.textContent=css;root.innerHTML=scrollers.replace('class="box"',`class="box" ${attributes}`).replace(/class="box" data-x /,'');const [source,copy]=await scrollbar();expect(source===21&&copy===21,`source ${source} output ${copy}`);
});
await check('scrollbar-import-layer',async()=>{
 // A rule for one element must not remove the imported one from another.
 const url=URL.createObjectURL(new Blob([`.box${wide}`],{type:'text/css'})),style=document.createElement('style');
 try{
  style.textContent=`@import url("${url}") layer(base);.box::-webkit-scrollbar-thumb:hover{background:red}.wrap${wide.replace('21px','9px')}#other${wide.replace('21px','9px')}`;const loaded=new Promise(done=>{style.onload=done;});document.head.append(style);await loaded;
  for(const html of [scrollers,scrollers+'<div class="box" id="other" style="overflow:scroll;width:100px;height:40px">b</div>']){root.innerHTML=html;const [source,copy]=await scrollbar();expect(source===21&&copy===21,`source ${source} output ${copy}`);}
 }finally{style.remove();URL.revokeObjectURL(url);}
});
await check('scrollbar-import-order',async()=>{
 // An imported rule stays before the rules of the sheet that imports it.
 const url=URL.createObjectURL(new Blob([`.box${wide}`],{type:'text/css'})),style=document.createElement('style');
 try{
  style.textContent=`@import url("${url}") layer(base);.box${wide.replace('21px','9px')}`;const loaded=new Promise(done=>{style.onload=done;});document.head.append(style);await loaded;
  root.innerHTML=scrollers;const [source,copy]=await scrollbar();expect(source===9&&copy===9,`source ${source} output ${copy}`);
 }finally{style.remove();URL.revokeObjectURL(url);}
});
for(const long of [false,true])await check(`scrollbar-private-attribute${long?'-long':''}`,async()=>{
 const rest=long?',.unused-class-name::-webkit-scrollbar'.repeat(500):'';root.innerHTML=scrollers.replace('class="box"','class="box" id="PUBLIC"')+'<div class="hidden-name" id="public" style="overflow:hidden">s</div>';
 for(const [selector,expected] of [['[id="public" i]','UNSUPPORTED_CONTENT'],['[id="pub\\6c ic" i]','UNSUPPORTED_CONTENT'],['[id="PUBLIC"]','none'],['[class~="box"]','none']]){
  rules.textContent=`${selector}::-webkit-scrollbar${rest}{width:21px}`;let svg='';const found=await code(async()=>{const snapshot=await capture(root,{exclude:['.hidden-name']});svg=(await snapshot.toSvg()).value;snapshot.dispose();});
  expect(found===expected,`${selector}: ${found}`);expect(!/public/.test(svg),'private id kept');
 }
});
for(const long of [false,true])await check(`scrollbar-private-space${long?'-long':''}`,async()=>{
 // Only ASCII spaces separate class names, and an id is one name even with spaces.
 const rest=long?',.unused-class-name::-webkit-scrollbar'.repeat(500):'';
 for(const [attribute,shown,hidden,selector] of [['id','A B','a b','[id="a b" i]'],['id','A\u00a0B','a\u00a0b','[id="a\u00a0b" i]'],['class','box A\u00a0B','hidden-name a\u00a0b','[class~="a\u00a0b" i]']]){
  root.innerHTML=scrollers+'<div class="hidden-name" style="overflow:hidden">s</div>';root.querySelector('.box').setAttribute(attribute,shown);root.querySelector('.hidden-name').setAttribute(attribute,hidden);
  rules.textContent=`${selector}::-webkit-scrollbar${rest}{width:21px}`;const found=await code(()=>capture(root,{exclude:['.hidden-name']}));expect(found==='UNSUPPORTED_CONTENT',`${selector}: ${found}`);
 }
});
await check('scrollbar-long-list-many-nodes',async()=>{
 rules.textContent=Array.from({length:600},(_,i)=>`.unused-class-name-${i}::-webkit-scrollbar`).join()+`,.box${wide}`;
 // An uncaptured element that matches every part must not use up the work limit either.
 for(const unseen of ['',`<b style="display:none" class="${Array.from({length:600},(_,i)=>`unused-class-name-${i}`).join(' ')}"></b>`]){
  root.innerHTML=scrollers+'<i></i>'.repeat(600)+unseen;const [source,copy]=await scrollbar();expect(source===21&&copy===21,`source ${source} output ${copy}`);
 }
});
await check('scrollbar-long-list-exclude',async()=>{
 rules.textContent=`.box::-webkit-scrollbar${',.unused-class-name::-webkit-scrollbar'.repeat(500)},[data-other]::-webkit-scrollbar{width:21px}`;root.innerHTML=scrollers+'<div class="secret" style="overflow:hidden">s</div>';
 const snapshot=await capture(root,{exclude:['.secret']}),svg=(await snapshot.toSvg()).value;snapshot.dispose();expect(/21px/.test(svg)&&!/unused-class|data-other/.test(svg),'unused selectors kept');
 rules.textContent=rules.textContent.replace('.box:','[class="box"]:');for(const exclude of [['.secret'],[]]){const next=await capture(root,{exclude}),value=(await next.toSvg()).value;next.dispose();expect(/21px/.test(value)&&!(exclude.length&&/unused-class/.test(value)),`attribute rule, ${exclude.length} excluded`);}
});
const narrow=wide.replace('21px','9px');
for(const [name,css] of Object.entries({'escaped-strong':`.md\\:w.md\\:w${wide}.box${narrow}`,'escaped-weak':`.md\\:w${wide}.wrap .box${narrow}`,'nesting-weak':`& .box${wide}.box${narrow}`,'nesting-strong':`& .box.box${wide}.box${narrow}`,'scope-strong':`:scope .box${wide}.box${narrow}`}))await check('scrollbar-specificity-'+name,async()=>{
 rules.textContent=css;root.innerHTML=scrollers.replace('class="box"','class="box md:w"');const [source,copy]=await scrollbar();expect(source===copy&&source===(/weak/.test(name)?9:21),`source ${source} output ${copy}`);
});
await check('scrollbar-quirks',async()=>{
 // Without a doctype class selectors ignore case. The capture must run inside that document.
 const page=`<style>.box${wide}</style><div id="t"><div class="Box" style="overflow:scroll;width:100px;height:40px">a</div><div id="side" class="secret" style="overflow:hidden">b</div></div><script type="module">import {capture} from '${location.origin}/dist/index.js';
  const t=document.querySelector('#t'),run=async options=>{try{const s=await capture(t,options),svg=(await s.toSvg()).value;s.dispose();return svg;}catch(e){return e.code??String(e);}};
  const plain=await run();document.querySelector('style').textContent='.Box${wide}';t.querySelector('.secret').className='box';const same=await run({exclude:['#side']});document.querySelector('style').textContent='.box:not(.Ü)${wide}';t.querySelector('.Box').className='Box ü';t.querySelector('#side').className='Ü';const other=await run({exclude:['#side']});t.querySelector('.Box').className='Box';t.querySelector('#side').className='secret';document.querySelector('style').textContent='.box:not(.SECRET)${wide}';parent.postMessage({mode:document.compatMode,plain,same,other,secret:await run({exclude:['.secret']})},'*');</script>`;
 const frame=document.createElement('iframe'),url=URL.createObjectURL(new Blob([page],{type:'text/html;charset=utf-8'}));
 try{
  const {mode,plain,same,other,secret}=await new Promise(done=>{addEventListener('message',event=>done(event.data),{once:true});frame.src=url;document.body.append(frame);});
  expect(mode==='BackCompat',mode);expect(/data-comins-scrollbar="s0"/.test(plain)&&/21px/.test(plain),`rule not kept ${plain.slice(0,80)}`);expect(/21px/.test(same),`shown name ${same.slice(0,80)}`);expect(other==='UNSUPPORTED_CONTENT',`other name ${other.slice(0,80)}`);expect(secret==='UNSUPPORTED_CONTENT',`private name ${secret.slice(0,80)}`);
 }finally{frame.remove();URL.revokeObjectURL(url);}
});
await check('scrollbar-broad-rules',async()=>{
 rules.textContent=Array.from({length:60},(_,i)=>`.wrap *:not(.n${i})::-webkit-scrollbar-thumb{border-radius:${i}px}`).join('');
 root.innerHTML=scrollers.replace('</div>','<i></i>'.repeat(5000)+'</div>');(await capture(root)).dispose();
});
await check('scrollbar-outer-negated',async()=>{
 document.body.classList.add('theme');
 try{rules.textContent=`.box${wide}:not(.theme *)${wide.replaceAll('21px','9px')}.box:not(.theme *)${wide.replaceAll('21px','9px')}:scope>.wrap .box${wide.replaceAll('21px','9px')}`;root.innerHTML=scrollers;const [source,copy]=await scrollbar();expect(source===21&&copy===21,`source ${source} output ${copy}`);}
 finally{document.body.classList.remove('theme');}
});
await check('scrollbar-nested-exclusion-unrelated',async()=>{
 root.innerHTML=scrollers+'<div class="secret" style="display:flow-root">s</div>';
 rules.textContent=`.wrap .box${wide}.modal,.drawer{& [data-scroll]${wide}}.modal:first-child,.drawer{& [data-scroll]${wide}& [data-scroll]${wide.replace('{',':vertical{')}}.secret,.unused{&${wide}}`;const [source,copy]=await scrollbar({exclude:['.secret']});expect(source===21&&copy===21,`source ${source} output ${copy}`);
 expect(!(await shoot({exclude:['.secret']})).svg.includes('secret'),'private class in output');
});

// Generated images combined with text equal the same inline content in an element.
for(const [name,parts] of Object.entries({'image-text':['U',' ab'],'text-image':['ab ','U'],'two-images':['U','U'],escaped:['a"\\b ','U','\u00e9']}))await check('generated-mix-'+name,async()=>{
 const css=parts.map(part=>part==='U'?`url(${picture})`:JSON.stringify(part)).join(' '),html=parts.map(part=>part==='U'?`<img src="${picture}" alt="">`:`<span>${part}</span>`).join('');
 await same('<div class="p">Text</div>',`<div class="p"><i style="font-style:normal">${html}</i>Text</div>`,2,`.p{width:200px;height:40px;background:#fff;color:#000}.p::before{content:${css}}`,'.p{width:200px;height:40px;background:#fff;color:#000}');
});
await check('generated-mix-limit',async()=>{
 // About 1 MB of incompressible pixels, repeated beyond the inline image limit.
 const noise=document.createElement('canvas');noise.width=noise.height=600;const c=noise.getContext('2d'),pixels=c.createImageData(600,600);let seed=1;for(let i=0;i<pixels.data.length;i++)pixels.data[i]=i%4===3?255:(seed=seed*16807%2147483647)&255;c.putImageData(pixels,0,0);
 rules.textContent=`.p::before{content:"a" url(${noise.toDataURL()})}`;root.innerHTML='<div class="p"></div>'.repeat(120);const found=await code(()=>shoot({timeoutMs:60_000}));expect(found==='OUTPUT_LIMIT',found);
});
await check('generated-mix-counter',async()=>{
 for(const content of [`url(${picture}) counter(x)`,`counter(x) url(${picture})`,`open-quote url(${picture})`,`"a" counter(x) url(${picture})`]){
  rules.textContent=`.p::before{content:${content}}`;root.innerHTML='<div class="p">Text</div>';const found=await code(()=>shoot());expect(found==='UNSUPPORTED_CONTENT',`${content.replace(picture,'U')} ${found}`);
 }
 rules.textContent='.p::before{content:"see url(x)" counter(x)}';root.innerHTML='<div class="p">Text</div>';expect(await code(()=>shoot())==='none','text that looks like an image');
});

await check('outline-source-unchanged',async()=>{
 let changed=0;const watch=new MutationObserver(list=>{changed+=list.filter(({attributeName})=>attributeName==='style').length;});
 rules.textContent='';root.innerHTML='<div style="background:#cdf"><span>Text</span></div>';const plain=await shoot();
 try{for(const [style,text] of [['','Text'],['','<span>Text</span>'],['content-visibility:auto','<span>Text</span>']]){
  root.innerHTML=`<div style="background:#cdf;outline:4px solid red;${style}">${text}</div>`;await rendered();const target=root.firstChild;watch.observe(target,{attributes:true,subtree:true});
  const snapshot=await capture(target);try{const {value}=await snapshot.toCanvas();expect(value.height===plain.height/(plain.width/target.getBoundingClientRect().width),`height ${value.height}`);value.width=value.height=0;}finally{snapshot.dispose();}
  changed+=watch.takeRecords().length;watch.disconnect();expect(!changed,`${changed} style changes`);
 }}finally{watch.disconnect();}
});
for(const contain of ['size','strict','inline-size','layout'])await check(`content-visibility-contain-${contain}`,()=>same(`<div style="content-visibility:auto;contain:${contain};${/^(?:size|strict)$/.test(contain)?'height:50px;':''}background:#cdf"><p>Text</p></div><b>End</b>`,`<div style="display:flow-root;${/^(?:size|strict)$/.test(contain)?'height:50px;':''}background:#cdf"><p>Text</p></div><b>End</b>`));

// Sampling differs anywhere in a part, not only where parts meet: up to 3 levels in WebKit, and one
// step of 16 in Chromium 156 software rendering. A bar that is off by one pixel differs by far more.
await check('long-source-horizontal',async()=>{
 const bars=width=>`<div style="position:relative;width:${width}px;height:60px;background:#fa0">${Array.from({length:Math.floor(width/29)},(_,i)=>`<i style="position:absolute;top:0;left:${i*29+7}px;height:60px;width:6px;background:#08f"></i>`).join('')}</div>`;
 for(const scale of [.4,.13]){
  const size={size:{kind:'scale',value:scale}};root.style.cssText='position:relative;width:8000px';root.innerHTML=bars(8000);const one=await shoot({},size);root.style.width='20000px';root.innerHTML=bars(20000);const parts=await shoot({},size);
  expect(parts.width===20000*scale,'width');let count=0;const limit=Math.floor(7900*scale);
  for(let y=0;y<one.height;y++)for(let x=0;x<limit;x++)for(let c=0;c<4;c++)if(Math.abs(one.data[(y*one.width+x)*4+c]-parts.data[(y*parts.width+x)*4+c])>16){count++;break;}
  expect(count===0,`scale ${scale}: ${count} pixels differ`);
 }
});
await check('long-source-extreme',async()=>{
 root.style.cssText='position:relative;width:200px';root.innerHTML='<div style="height:100000px;background:#0a0"></div>';
 const image=await shoot({},{size:{kind:'pixels',width:2,height:100},fit:'stretch'});expect(image.height===100&&image.data.every((v,i)=>Math.abs(v-[0,170,0,255][i%4])<3),'solid color');
});
await check('long-source-abort',async()=>{
 root.style.cssText='position:relative;width:200px';root.innerHTML=bands(20000);const snapshot=await capture(root),create=document.createElement,made=[],control=new AbortController(),draw=CanvasRenderingContext2D.prototype.drawImage;let draws=0;
 document.createElement=function(...args){const value=create.apply(this,args);if(args[0]==='canvas')made.push(value);return value;};
 CanvasRenderingContext2D.prototype.drawImage=function(...args){const value=draw.apply(this,args);if(args[0] instanceof HTMLCanvasElement&&this.canvas.width>1&&++draws===2)control.abort();return value;};
 try{const found=await code(()=>snapshot.toCanvas({size:{kind:'scale',value:.3},signal:control.signal}));if(!draws&&found==='none')return;// Some engine paths draw the SVG at its final size without parts.
  expect(found==='ABORTED'&&draws===2,`${found} after ${draws}`);expect(made.length,'no canvas');await until(()=>made.every(canvas=>!canvas.width&&!canvas.height),'canvas kept');}
 finally{document.createElement=create;CanvasRenderingContext2D.prototype.drawImage=draw;snapshot.dispose();}
});
// A lost GPU context leaves a blank canvas without an exception. The event stands in for a real loss.
for(const [name,losses,wanted] of [['once',1,'none'],['twice',9,'ENGINE_FAILED']])await check('context-lost-'+name,async()=>{
 root.innerHTML='<div style="height:20px;background:#0a0"></div>';const snapshot=await capture(root),encode=HTMLCanvasElement.prototype.toBlob,used=[];
 HTMLCanvasElement.prototype.toBlob=function(done,...args){used.push(this);if(used.length<=losses){this.getContext('2d').clearRect(0,0,this.width,this.height);this.dispatchEvent(new Event('contextlost'));}return encode.call(this,done,...args);};
 try{
  let blob;const found=await code(async()=>{blob=(await snapshot.toBlob()).value;});expect(found===wanted&&used.length===2,`${found} after ${used.length}`);
  if(blob){const image=await createImageBitmap(blob),canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');context.drawImage(image,0,0);const pixel=`${context.getImageData(5,5,1,1).data}`;image.close();canvas.width=canvas.height=0;expect(pixel==='0,170,0,255','blank image');}
  await until(()=>used.every(canvas=>!canvas.width&&!canvas.height),'canvas kept');
 }finally{HTMLCanvasElement.prototype.toBlob=encode;snapshot.dispose();}
});
// toCanvas() finishes drawing by encoding a one-pixel copy, and a loss during the drawing shows only then.
for(const stop of [false,true])await check(`context-lost-canvas${stop?'-abort':''}`,async()=>{
 root.innerHTML='<div style="height:20px;background:#0a0"></div>';const snapshot=await capture(root),{drawImage:draw}=CanvasRenderingContext2D.prototype,{toBlob:encode}=HTMLCanvasElement.prototype,control=new AbortController();let first,copy;
 CanvasRenderingContext2D.prototype.drawImage=function(...args){if(this.canvas.width===1&&this.canvas.height===1&&!copy){first=args[0];copy=this.canvas;}return draw.apply(this,args);};
 HTMLCanvasElement.prototype.toBlob=function(done,...args){return encode.call(this,blob=>{if(this===copy){if(stop)control.abort();else first.dispatchEvent(new Event('contextlost'));}done(blob);},...args);};
 try{
  let value;const found=await code(async()=>{({value}=await snapshot.toCanvas({signal:control.signal}));});
  expect(first&&found===(stop?'ABORTED':'none')&&value!==first,`${found}, lost canvas returned`);if(value){expect(value.width>1,'empty canvas');value.width=value.height=0;}
  await until(()=>!first.width&&!copy.width,'canvas kept');
 }finally{CanvasRenderingContext2D.prototype.drawImage=draw;HTMLCanvasElement.prototype.toBlob=encode;snapshot.dispose();}
});
// Every part reuses one source canvas. Resetting it also resets a loss that no event reported. Some losses show only
// after the canvas was read.
for(const [late,mark,unread] of [[false,false],[true,false],[true,true],[true,false,true]])await check(`context-lost-part${late?'-late':''}${mark?'-watermark':''}${unread?'-unread':''}`,async()=>{
 root.innerHTML='<div style="height:20000px;background:#0a0"></div>';const snapshot=await capture(root),draw=CanvasRenderingContext2D.prototype.drawImage;
 // Cropping makes every engine path draw the source in parts.
 const options={size:{kind:'scale',value:.3},crop:{x:0,y:0,width:20,height:19000},...(mark?{watermark:{kind:'text',text:'W',fontSizeRatio:.5}}:{})},size=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,'width');let parts=0,lose=0;
 CanvasRenderingContext2D.prototype.drawImage=function(...args){
  const value=draw.apply(this,args),source=args[0];
  if(unread&&this.canvas.width===1&&source.finish)source.finish();
  if(!(source instanceof HTMLCanvasElement))delete this.isContextLost;
  else if(this.canvas.width>1&&++parts===lose){
   let lost=!late,reset=false;if(unread)source.finish=()=>{lost=!reset;};else queueMicrotask(()=>{lost=!reset;});source.getContext('2d').isContextLost=()=>lost;
   Object.defineProperty(source,'width',{configurable:true,get(){return size.get.call(this);},set(value){reset=true;lost=false;delete this.finish;delete this.width;this.width=value;}});
  }
  return value;};
 try{
  await snapshot.toBlob(options);const all=parts;expect(all>1,`${all} parts`);
  for(lose=1;lose<=all;lose++){parts=0;await snapshot.toBlob(options);expect(parts===all*2,`part ${lose}: ${parts} of ${all*2}`);}
 }finally{CanvasRenderingContext2D.prototype.drawImage=draw;snapshot.dispose();}
});
await check('blocked-watermark',async()=>{
 const frame=document.createElement('iframe');
 try{
  const result=new Promise(done=>{globalThis.addEventListener('message',event=>done(event.data),{once:true});});
  frame.srcdoc=`<!doctype html><meta http-equiv="Content-Security-Policy" content="img-src 'self'"><div id="t" style="width:40px;height:40px;background:red">x</div><script type="module">import {capture} from '/dist/index.js';let r;try{const s=await capture(t);await s.toCanvas({watermark:{kind:'image',source:await(await fetch('${picture}')).blob()}});r='canvas';}catch(e){r=e.code+'/'+e.stage;}parent.postMessage(r,'*');<\/script>`;
  frame.width=frame.height=100;document.body.append(frame);const value=await result;expect(value==='UNSUPPORTED_ENVIRONMENT/output',value);
 }finally{frame.remove();}
});
await check('container-type-margins',()=>same('<div style="background:#eee"><div style="container-type:inline-size;background:#cdf"><p style="margin:16px 0">Text</p></div><b>End</b></div>','<div style="background:#eee"><div style="display:flow-root;background:#cdf"><p style="margin:16px 0">Text</p></div><b>End</b></div>'));
results.status=Object.values(results).every(v=>v==='passed')?'passed':'failed';
output.textContent=JSON.stringify(results);
