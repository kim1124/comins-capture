import {capture} from '/dist/index.js';
import {inspectDom} from '/dist/dom/inspect.js';
import {createOperation} from '/dist/lifecycle/operation.js';
import {fontData} from '/font-fixture.mjs';
const root=document.querySelector('#fixture'), output=document.querySelector('#results');
const css=text=>{const el=document.createElement('style');el.textContent=text;document.head.append(el);return el;};
const face=(id,range)=>`@font-face{font-family:Chunks;src:url("${fontData}#${id}");unicode-range:${range}}`;
const expect=(v,msg)=>{if(!v)throw Error(msg);};
const results={};
try {
  const ranges=['U+0-7F','U+AC00-D7A3','U+1F6??',...Array.from({length:27},(_,i)=>'U+'+(0x4e00+i).toString(16))];
  const style=css(ranges.map((range,i)=>face(i,range)).join('\n'));
  await document.fonts.load('20px Chunks','A');
  const bytes=Uint8Array.from(atob(fontData.split(',')[1]),ch=>ch.charCodeAt(0));
  let calls=0;
  const options={resources:{resolve:async()=>{calls++;return new Blob([bytes],{type:'font/ttf'});}}};
  const pixels=async snapshot=>{
    const canvas=(await snapshot.toCanvas()).value;
    return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  };
  const shot=await capture(root,options);
  try{
    const svg=(await shot.toSvg()).value;
    results.calls=calls;results.embedded=(svg.match(/@font-face/g)||[]).length;
    expect(svg.includes('>A<')&&svg.includes(fontData),'SVG font or text');
    expect(calls===1&&results.embedded===1,'unused font chunks');
    const rendered=await pixels(shot);
    const original=style.textContent;
    style.textContent=face(0,'U+0-7F');
    await document.fonts.load('20px Chunks','A');
    const reference=await capture(root,options);
    try{
      const expected=await pixels(reference);
      results.ink=rendered.filter((v,i)=>i%4===3&&v===255).length;
      expect(results.ink>50&&expected.length===rendered.length&&rendered.every((v,i)=>v===expected[i]),'pixel comparison');
    }finally{reference.dispose();style.textContent=original;}
  }finally{shot.dispose();}
  const op=createOperation('prepare');
  const check=async(name,count,change)=>{
    const source=await inspectDom(root,op);
    try{
      results[name]=source.fonts.length;expect(source.fonts.length===count,name);
      source.assertUnchanged();
      if(change){
        change();let code;try{source.assertUnchanged();}catch(e){code=e.code;}
        expect(code==='SOURCE_CHANGED',name+' invalidation');
      }
    }finally{source.dispose();}
  };
  try{
    root.textContent='가😀';await check('unicode',3);
    root.textContent='a';root.style.textTransform='uppercase';await check('transformed',30);root.style.textTransform='';
    const pseudo=css('#fixture::after{content:"가"}');await check('generated',30);pseudo.remove();
    const media=css('@media print{'+face('print','U+61')+'}');
    await check('print',1,()=>{media.sheet.cssRules[0].media.mediaText='all';});
    await check('active',2);media.remove();
    const disabled=css(face('disabled','U+61'));disabled.sheet.disabled=true;
    await check('disabled',1,()=>{disabled.sheet.disabled=false;});
    disabled.media='print';await check('sheet',1,()=>{disabled.media='all';});disabled.remove();
    const inactive=css('@import url("data:text/css,'+encodeURIComponent(face('import','U+61'))+'") print;');
    await check('importPrint',1,()=>{inactive.sheet.cssRules[0].media.mediaText='all';});inactive.remove();
    const unrelated=css('@media print{#outside{color:red}}');
    const stable=await inspectDom(root,op);
    try{
      unrelated.sheet.cssRules[0].media.mediaText='all';
      stable.assertUnchanged();results.unrelated='stable';
    }finally{stable.dispose();unrelated.remove();}
    const first=css('#fixture::first-letter{text-transform:none}');
    await check('firstLetter',1,()=>{first.sheet.cssRules[0].style.textTransform='uppercase';});first.remove();
    const invalid=css('@font-face{font-family:Chunks;src:local("Unknown");unicode-range:U+61}');
    let code;
    try{(await inspectDom(root,op)).dispose();}catch(e){code=e.code;}
    expect(code==='RESOURCE_UNVERIFIABLE','active local font');invalid.remove();
    style.remove();
  }finally{op.close();}
  results.status='passed';
}catch(e){results.status='failed';results.error=e.code||e.message;}
output.textContent=JSON.stringify(results);
