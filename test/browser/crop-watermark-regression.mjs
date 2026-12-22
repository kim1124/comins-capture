import {capture} from '/dist/index.js';
const results=[],files={},source=document.querySelector('#source');
const report={revision:'crop-watermark-regression-1',userAgent:navigator.userAgent,dpr:devicePixelRatio,viewport:{width:innerWidth,height:innerHeight},results};
const expect=(value,message)=>{if(!value)throw Error(message);};
const makeCanvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
const ctx=c=>c.getContext('2d');
const pixels=c=>ctx(c).getImageData(0,0,c.width,c.height).data;
function difference(a,b){expect(a.width===b.width&&a.height===b.height,'dimensions differ');const x=pixels(a),y=pixels(b);let changed=0,maxDelta=0;for(let i=0;i<x.length;i++)if(x[i]!==y[i]){changed++;maxDelta=Math.max(maxDelta,Math.abs(x[i]-y[i]));}return {changedChannels:changed,maxDelta};}
function reference(base,crop,actual){const canvas=makeCanvas(actual.meta.width,actual.meta.height),draw=actual.meta.contentRect;ctx(canvas).drawImage(base,crop.x,crop.y,crop.width,crop.height,draw.x,draw.y,draw.width,draw.height);return canvas;}
async function decode(blob){const image=new Image(),url=blob.type==='image/svg+xml'?null:URL.createObjectURL(blob);try{image.src=url??('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(await blob.text()));await image.decode();const c=makeCanvas(image.naturalWidth,image.naturalHeight);ctx(c).drawImage(image,0,0);return c;}finally{image.removeAttribute('src');if(url)URL.revokeObjectURL(url);}}
const blob=c=>new Promise(r=>c.toBlob(r,'image/png'));
const bytes=async b=>[...new Uint8Array(await b.arrayBuffer())];
async function check(name,work){const row={name,status:'failed'};try{Object.assign(row,await work());row.status='pass';}catch(error){row.error=error.code??error.message;}results.push(row);}
const clean=c=>{if(c)c.width=c.height=0;};
let snapshot,base;
try{
 await document.fonts.ready;
 const range=document.createRange();range.selectNodeContents(source.querySelector('p'));
 const before=[...range.getClientRects()].map(r=>({x:r.x,y:r.y,width:r.width,height:r.height}));
 snapshot=await capture(source);base=(await snapshot.toCanvas()).value;
 const original=(await snapshot.toSvg()).value;files['original.png']=base.toDataURL();
 for(const [name,crop,options] of [
  ['integer',{x:24,y:140,width:320,height:240},{}],
  ['fractional-shrink',{x:10.25,y:20.5,width:400.5,height:300.25},{size:{kind:'scale',value:.5}}],
  ['fractional-contain',{x:10.25,y:20.5,width:400.5,height:300.25},{size:{kind:'pixels',width:200,height:200}}],
 ])await check(`${name} equals independent full-source Canvas ROI`,async()=>{
  const out=await snapshot.toCanvas({crop,...options}),expected=reference(base,crop,out);try{const diff=difference(out.value,expected);expect(diff.changedChannels===0,'strict crop ROI mismatch');expect(JSON.stringify(out.meta.cropRect)===JSON.stringify(crop),'source-local crop metadata mismatch');expect(out.meta.sourceRect.width===640&&out.meta.sourceRect.height===420,'sourceRect mutated');files[`${name}.png`]=out.value.toDataURL();return {crop,difference:diff,width:out.meta.width,height:out.meta.height};}finally{clean(out.value);clean(expected);}
 });
 await check('SVG crop rejects both source-bearing return paths',async()=>{
  const crop={x:24,y:140,width:320,height:240};
  for(const run of [()=>snapshot.toSvg({crop}),()=>snapshot.toBlob({format:'svg',crop})]){
   let code;try{await run();}catch(error){code=error.code;}expect(code==='INVALID_OPTIONS','SVG crop exposed source');
  }
 });
 await check('crop sizing fit alignment and paper metadata',async()=>{
  const crop={x:10.25,y:20.5,width:100.5,height:50.25};
  const raster=await snapshot.toCanvas({crop});expect(raster.meta.width===101&&raster.meta.height===50,'fractional raster size');clean(raster.value);
  for(const fit of ['contain','cover','stretch'])for(const x of [0,.5,1]){const out=await snapshot.toCanvas({crop,size:{kind:'pixels',width:200,height:200},fit,align:{x,y:x}});expect(out.meta.width===200&&out.meta.height===200,'custom output mismatch');clean(out.value);}
  const paper=await snapshot.toCanvas({crop,size:{kind:'paper',name:'A4',ppi:96,marginMm:{top:10,right:10,bottom:10,left:10}}});expect(paper.meta.unit==='px'&&paper.meta.width===794,'paper unit changed');clean(paper.value);
 });
 await check('XML forbidden watermark characters reject and valid XML parses',async()=>{
  for(const text of ['\ufffe','\uffff','\ud800']){let code;try{await snapshot.toSvg({watermark:{kind:'text',text}});}catch(error){code=error.code;}expect(code==='INVALID_OPTIONS','invalid XML text accepted');}
  const out=await snapshot.toSvg({watermark:{kind:'text',text:'<>& 한글 😀'}});expect(!new DOMParser().parseFromString(out.value,'image/svg+xml').querySelector('parsererror'),'invalid XML');
 });
 await check('DOMRect crop rejects while converted source-local values work',async()=>{
  let code;try{await snapshot.toCanvas({crop:new DOMRectReadOnly(0,0,100,50)});}catch(error){code=error.code;}expect(code==='INVALID_OPTIONS','DOMRect accepted');
  const rect=new DOMRectReadOnly(0,0,100,50),out=await snapshot.toCanvas({crop:{x:rect.x,y:rect.y,width:rect.width,height:rect.height}});expect(out.meta.width===100,'converted crop failed');clean(out.value);
 });
 const imageCanvas=makeCanvas(100,50);ctx(imageCanvas).fillStyle='#ff0000';ctx(imageCanvas).fillRect(0,0,100,50);const imageBlob=await blob(imageCanvas);clean(imageCanvas);
 await check('text literal is one SVG text node and the last viewport layer',async()=>{
  const mark={kind:'text',text:'<script>& 한글',fontSizeRatio:.08,color:'#123456'},out=await snapshot.toSvg({watermark:mark});
  const root=new DOMParser().parseFromString(out.value,'image/svg+xml').documentElement,text=root.lastElementChild.querySelector('text');expect(text?.textContent===mark.text,'text interpreted as markup');expect(!root.querySelector('script'),'script node inserted');expect(text.getAttribute('font-family')==='sans-serif','generic font lost');expect(out.meta.watermarkRect.width>0,'ink rect missing');return {watermarkRect:out.meta.watermarkRect};
 });
 for(const scale of [1,2,.5])await check(`image overlay final viewport composition scale ${scale}`,async()=>{
  const options={crop:{x:0,y:0,width:400,height:200},size:{kind:'scale',value:scale}},cleanOut=await snapshot.toCanvas(options),marked=await snapshot.toCanvas({...options,watermark:{kind:'image',source:imageBlob}}),box=marked.meta.watermarkRect;
  try{const short=Math.min(marked.meta.width,marked.meta.height),inset=short*.02,width=short*.2;expect(box.width===width&&box.height===width/2,'image not sized at final resolution');expect(box.x===marked.meta.width-inset-width&&box.y===marked.meta.height-inset-width/2,'normalized placement mismatch');
   const x=Math.floor(box.x+box.width/2),y=Math.floor(box.y+box.height/2),before=ctx(cleanOut.value).getImageData(x,y,1,1).data,after=ctx(marked.value).getImageData(x,y,1,1).data;
   expect(after[0]>=before[0]&&after[1]<before[1]&&after[2]<before[2],'red overlay not visible');
   const expected=makeCanvas(marked.meta.width,marked.meta.height);ctx(expected).drawImage(cleanOut.value,0,0);ctx(expected).globalAlpha=.25;const stamp=await decode(imageBlob);ctx(expected).drawImage(stamp,box.x,box.y,box.width,box.height);clean(stamp);
   const middle=ctx(expected).getImageData(x,y,1,1).data;expect([...after].every((value,i)=>value===middle[i]),'overlay opacity differs from one final-resolution draw');clean(expected);
   files[`image-overlay-${scale}.png`]=marked.value.toDataURL();return {box,before:[...before],after:[...after]};
  }finally{clean(cleanOut.value);clean(marked.value);}
 });
 await check('SVG image layer uses only prepared PNG and preserves source',async()=>{
  const out=await snapshot.toSvg({watermark:{kind:'image',source:imageBlob}}),root=new DOMParser().parseFromString(out.value,'image/svg+xml').documentElement;
  expect(root.querySelectorAll('foreignObject').length===1,'source flattened');expect(root.lastElementChild.querySelector('image')?.getAttribute('href').startsWith('data:image/png;base64,'),'unprepared image href');const decoded=await decode(new Blob([out.value],{type:'image/svg+xml'}));clean(decoded);return {watermarkRect:out.meta.watermarkRect};
 });
 await check('Canvas PNG SVG blob encoder parity and zero/null shape',async()=>{
  const crop={x:0,y:0,width:400,height:200},watermark={kind:'image',source:imageBlob},options={crop,watermark};
  const canvasOut=await snapshot.toCanvas(options),png=await snapshot.toBlob({...options,format:'png'}),decoded=await decode(png.value);try{expect(difference(canvasOut.value,decoded).changedChannels===0,'PNG encoder Canvas differs');}finally{clean(canvasOut.value);clean(decoded);}
  const svg=await snapshot.toSvg({watermark}),svgBlob=await snapshot.toBlob({watermark,format:'svg'});expect(svg.value===await svgBlob.value.text(),'SVG blob/string differ');
  const cleanSvg=await snapshot.toSvg(),cleanPng=await snapshot.toBlob();
  for(const watermark of [null,{kind:'text',text:'valid',opacity:0},{kind:'image',source:imageBlob,opacity:0}]){
   const noSvg=await snapshot.toSvg({watermark}),noPng=await snapshot.toBlob({watermark});expect(noSvg.value===cleanSvg.value,'null/zero changed SVG');expect(JSON.stringify(await bytes(noPng.value))===JSON.stringify(await bytes(cleanPng.value)),'null/zero changed PNG');expect(JSON.stringify(Object.keys(noSvg.meta))===JSON.stringify(Object.keys(cleanSvg.meta)),'zero watermark metadata key leaked');
  }
  for(const format of ['jpeg','webp']){try{const out=await snapshot.toBlob({...options,format});expect(out.value.type===`image/${format}`,'encoder MIME differs');expect(out.meta.watermarkRect.width===40,'encoder overlay misplaced');}catch(error){if(error.code!=='FORMAT_UNSUPPORTED')throw error;return {unsupportedNativeEncoder:format};}}
  return {pngParity:true,svgBlobParity:true};
 });
 await check('watermark image rejects non-raster decode and bounds',async()=>{
  for(const source of ['https://example.invalid/a.png',new Blob(['<svg/>'],{type:'image/svg+xml'}),new Blob(['not an image'],{type:'image/png'})]){
   let error;try{await snapshot.toSvg({watermark:{kind:'image',source}});}catch(e){error=e;}expect(['INVALID_OPTIONS','RESOURCE_UNVERIFIABLE','RESOURCE_FAILED'].includes(error?.code),'unsafe source accepted');
  }
  return {nextCleanOutput:(await snapshot.toSvg()).value===original};
 });
 await check('watermark rejects GIF bytes mislabeled as PNG before image decode',async()=>{
  const gif=Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='),c=>c.charCodeAt(0));let error;
  try{await snapshot.toSvg({watermark:{kind:'image',source:new Blob([gif],{type:'image/png'})}});}catch(e){error=e;}
  expect(error?.code==='RESOURCE_UNVERIFIABLE','MIME-spoofed GIF accepted');expect((await snapshot.toSvg()).value===original,'Format failure poisoned snapshot');
  return {declaredMime:'image/png',actualFixture:'GIF',rejected:true};
 });
 for(const phase of ['prepare','overlay'])for(const kind of ['abort','timeout','dispose'])await check(`${phase} decode ${kind} retains lease and releases canvases`,async()=>{
  const current=await capture(source),descriptor=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'decode'),allocated=[],create=document.createElement;let unblock,entered,count=0;const gate=new Promise(r=>unblock=r),started=new Promise(r=>entered=r),controller=new AbortController();
  document.createElement=function(...args){const value=create.apply(this,args);if(args[0]==='canvas')allocated.push(value);return value;};
  Object.defineProperty(HTMLImageElement.prototype,'decode',{...descriptor,value:async function(...args){await descriptor.value.apply(this,args);count++;if(count===(phase==='prepare'?1:3)){entered();await gate;}}});
  try{
   const pending=current.toCanvas({crop:{x:0,y:0,width:400,height:200},watermark:{kind:'image',source:imageBlob},...(kind==='timeout'?{timeoutMs:100}:{signal:controller.signal})});
   const outcome=pending.then(value=>{clean(value.value);return 'unexpected-success';},error=>error.code);await Promise.race([started,outcome.then(value=>{throw Error(`decode phase not reached: ${value}`);})]);
   if(kind==='abort')controller.abort();if(kind==='dispose')current.dispose();expect(await outcome===({abort:'ABORTED',timeout:'TIMEOUT',dispose:'DISPOSED'}[kind]),'wrong cancellation code');
   if(kind!=='dispose'){let busy;try{await current.toSvg();}catch(error){busy=error.code;}expect(busy==='BUSY','decode drain lost lease');}
   unblock();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);expect(allocated.every(c=>!c.width&&!c.height),'temporary Canvas retained');if(kind!=='dispose')await current.toSvg();return {allocated:allocated.length};
  }finally{unblock();document.createElement=create;Object.defineProperty(HTMLImageElement.prototype,'decode',descriptor);current.dispose();}
 });
 await check('source DOM text runs and original SVG stay immutable',async()=>{expect(JSON.stringify(before)===JSON.stringify([...range.getClientRects()].map(r=>({x:r.x,y:r.y,width:r.width,height:r.height}))),'source text layout changed');expect((await snapshot.toSvg()).value===original,'original SVG changed');return {lines:before.length};});
}catch(error){results.push({name:'fixture setup',status:'failed',error:error.code??error.message});}
finally{clean(base);snapshot?.dispose();}
report.status=results.every(row=>row.status==='pass')?'pass':'failed';report.completedAt=new Date().toISOString();
globalThis.cropWatermarkRegressionResults=report;globalThis.cropWatermarkRegressionFiles=files;document.body.dataset.cropWatermarkRegression=report.status;document.querySelector('#results').textContent=JSON.stringify(report,null,2);
