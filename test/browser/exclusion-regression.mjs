import {capture} from '/dist/index.js';
const results=[],files={};
const expect=(ok,message)=>{if(!ok)throw Error(message);};
async function check(name,work){try{await work();results.push({name,status:'pass'});}catch(error){results.push({name,status:'failed',error:error.code??error.message});}}
const mount=()=>{const el=document.createElement('div');el.className='source';el.innerHTML='<div class="omit" title="EXCLUDED_TITLE"><span>EXCLUDED_TEXT</span></div><p>Visible after toolbar</p>';document.querySelector('#fixture').append(el);return el;};
async function output(el,options={}){const snapshot=await capture(el,options);try{return {svg:(await snapshot.toSvg()).value,canvas:(await snapshot.toCanvas()).value};}finally{snapshot.dispose();}}
function pixels(c){return c.getContext('2d').getImageData(0,0,c.width,c.height).data;}
await check('exclude removes text/attributes while preserving source and surrounding pixels',async()=>{
 const el=mount(),original=el.outerHTML;let actual,control;
 try{
  actual=await output(el,{exclude:['.omit']});expect(el.outerHTML===original,'Original DOM changed');
  expect(!actual.svg.includes('EXCLUDED_TEXT')&&!actual.svg.includes('EXCLUDED_TITLE'),'Excluded content survived');
  files['excluded.svg']=actual.svg;
  el.querySelector('.omit').style.visibility='hidden';control=await output(el);
  const a=pixels(actual.canvas),b=pixels(control.canvas);expect(a.length===b.length&&a.every((v,i)=>v===b[i]),'Surrounding geometry/pixels changed');
 }finally{if(actual)actual.canvas.width=actual.canvas.height=0;if(control)control.canvas.width=control.canvas.height=0;el.remove();}
});
await check('empty and unmatched lists preserve existing serialized output',async()=>{
 const el=mount();let a,b,c;try{a=await output(el);b=await output(el,{exclude:[]});c=await output(el,{exclude:['.missing']});expect(a.svg===b.svg&&a.svg===c.svg,'No-match output changed');}finally{for(const o of [a,b,c])if(o)o.canvas.width=o.canvas.height=0;el.remove();}
});
await check('exclude list is copied before ready and nested matches collapse',async()=>{
 const el=mount(),exclude=['.omit','span'];let result;
 try{result=await output(el,{exclude,ready:async()=>{exclude.splice(0,exclude.length,'.missing');}});expect(!result.svg.includes('EXCLUDED_TEXT'),'Mutable options changed policy');}finally{if(result)result.canvas.width=result.canvas.height=0;el.remove();}
});
for(const [name,selector] of [['root','.source'],['invalid','[']])await check(`${name} selector rejects with INVALID_OPTIONS`,async()=>{
 const el=mount();let snapshot;try{try{snapshot=await capture(el,{exclude:[selector]});throw Error('Unexpected success');}catch(error){expect(error.code==='INVALID_OPTIONS',`Unexpected ${error.code??error.message}`);}}finally{snapshot?.dispose();el.remove();}
});
await check('excluded unsupported input does not bypass source validation',async()=>{
 const el=mount();el.querySelector('.omit').innerHTML='<input value="private">';let snapshot;
 try{try{snapshot=await capture(el,{exclude:['.omit']});throw Error('Unexpected success');}catch(error){expect(error.code==='UNSUPPORTED_CONTENT','Source allowlist bypassed');}}finally{snapshot?.dispose();el.remove();}
});
await check('inline exclusion fails rather than claiming stable layout',async()=>{
 const el=mount();let snapshot;try{try{snapshot=await capture(el,{exclude:['span']});throw Error('Unexpected success');}catch(error){expect(error.code==='UNSUPPORTED_CONTENT','Inline geometry not guarded');}}finally{snapshot?.dispose();el.remove();}
});
await check('exclusive image/pseudo styles are removed but shared visible text remains',async()=>{
 const el=mount(),style=document.createElement('style'),probe=document.createElement('canvas');probe.width=probe.height=2;probe.getContext('2d').fillStyle='#ff00ff';probe.getContext('2d').fillRect(0,0,2,2);
 const uri=probe.toDataURL(),blob=await new Promise(resolve=>probe.toBlob(resolve));
 style.textContent=`.private-pseudo::before{content:"EXCLUDED_PSEUDO"}.private-pseudo{background-image:url("${uri}")}`;document.head.append(style);
 el.querySelector('.omit').classList.add('private-pseudo');el.querySelector('p').textContent='EXCLUDED_TEXT';let result,calls=0;
 try{result=await output(el,{exclude:['.omit'],resources:{resolve:async()=>{calls++;return blob;}}});expect(calls>0,'Excluded resources bypassed validation');expect(!result.svg.includes('EXCLUDED_PSEUDO')&&!result.svg.includes(uri),'Exclusive pseudo/image bytes survived');const parsed=new DOMParser().parseFromString(result.svg,'image/svg+xml');expect(parsed.documentElement.textContent.includes('EXCLUDED_TEXT'),'Shared visible text removed');}finally{if(result)result.canvas.width=result.canvas.height=0;probe.width=probe.height=0;style.remove();el.remove();}
});
await check('excluded image still requires the existing resolver/network policy',async()=>{
 const el=mount(),probe=document.createElement('canvas');probe.width=probe.height=1;el.querySelector('.omit').style.backgroundImage=`url("${probe.toDataURL()}")`;let snapshot;
 try{try{snapshot=await capture(el,{exclude:['.omit']});throw Error('Unexpected success');}catch(error){expect(error.code==='NETWORK_DISABLED','Resource policy bypassed');}}finally{snapshot?.dispose();probe.width=probe.height=0;el.remove();}
});
await check('flex parent fails rather than changing intrinsic baseline layout',async()=>{
 const el=mount();el.style.display='flex';let snapshot;
 try{try{snapshot=await capture(el,{exclude:['.omit']});throw Error('Unexpected success');}catch(error){expect(error.code==='UNSUPPORTED_CONTENT','Flex boundary not guarded');}}finally{snapshot?.dispose();el.remove();}
});
await check('exclusion combines with per-output crop and watermark without restoring text',async()=>{
 const el=mount(),original=el.outerHTML;let snapshot,canvas;
 try{
  snapshot=await capture(el,{exclude:['.omit']});
  const options={crop:{x:0,y:0,width:300,height:100},watermark:{kind:'text',text:'Preview',opacity:.25}};
  const svg=await snapshot.toSvg({watermark:options.watermark}),svgBlob=await snapshot.toBlob({watermark:options.watermark,format:'svg'}),raster=await snapshot.toCanvas(options);canvas=raster.value;
  expect(svg.value===await svgBlob.value.text(),'SVG Blob mismatch');expect(!svg.value.includes('EXCLUDED_TEXT'),'Excluded text restored by output');
  expect(svg.value.includes('Preview')&&svg.meta.watermarkRect&&raster.meta.cropRect,'Output transforms missing');
  expect(canvas.width===300&&canvas.height===100,'Combined dimensions changed');expect(el.outerHTML===original,'Source mutated');
 }finally{snapshot?.dispose();if(canvas)canvas.width=canvas.height=0;el.remove();}
});
await check('source classes cannot impersonate engine-owned exclusion rules',async()=>{
 const el=mount(),style=document.createElement('style');style.textContent='.omit::before{content:"EXCLUDED_COLLISION"}';document.head.append(style);el.querySelector('p').className=Array.from({length:100},(_,i)=>`c${i+1}`).join(' ');let snapshot;
 try{try{snapshot=await capture(el,{exclude:['.omit']});throw Error('Unexpected success');}catch(error){expect(error.code==='UNSUPPORTED_CONTENT','Engine class ownership collision accepted');}}finally{snapshot?.dispose();style.remove();el.remove();}
});
await check('same URL counts each image against the aggregate before decode',async()=>{
 const el=mount(),canvas=document.createElement('canvas');canvas.width=canvas.height=1;
 const url=canvas.toDataURL();let calls=0,snapshot;
 try{
  for(let i=0;i<5;i++){const img=new Image();img.src=url;el.append(img);await img.decode();}
  try{snapshot=await capture(el,{resources:{resolve:async()=>{calls++;return new Blob([new Uint8Array(16_000_000)],{type:'image/png'});}}});throw Error('Unexpected success');}
  catch(error){expect(calls===1&&error.code==='OUTPUT_LIMIT'&&error.stage==='prepare','Repeated references did not trigger preparation limit');}
 }finally{snapshot?.dispose();el.remove();}
});
const report={status:results.every(row=>row.status==='pass')?'pass':'failed',userAgent:navigator.userAgent,dpr:devicePixelRatio,results,completedAt:new Date().toISOString()};
globalThis.exclusionRegressionResults=report;globalThis.exclusionRegressionFiles=files;document.body.dataset.exclusionRegression=report.status;document.querySelector('#results').textContent=JSON.stringify(report,null,2);
