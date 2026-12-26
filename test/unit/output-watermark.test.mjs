import test from 'node:test';
import assert from 'node:assert/strict';
import {createOperation} from '../../dist/lifecycle/operation.js';
import {planLayout} from '../../dist/geometry/layout.js';
const pngBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=','base64');
const {normalizeWatermark,prepareWatermark}=await import('../../dist/output/watermark.js').catch(()=>({}));
const plan=planLayout({width:400,height:200},{},'svg');
function documentStub(){let reads=0,images=0,canvases=0;return {get counts(){return {reads,images,canvases};},defaultView:{Blob,FileReader:class{readAsDataURL(){reads++;this.result='data:image/png;base64,AA==';queueMicrotask(()=>this.onload());}},Image:class{constructor(){images++;this.naturalWidth=100;this.naturalHeight=50;}async decode(){}removeAttribute(){}}},createElement(){canvases++;return {width:300,height:150,getContext(){return {measureText(){return {actualBoundingBoxLeft:1,actualBoundingBoxRight:19,actualBoundingBoxAscent:6,actualBoundingBoxDescent:2};}}}};}};}
async function prepare(input,doc=documentStub()){const op=createOperation('output');try{return await prepareWatermark(normalizeWatermark(input),plan,doc,op);}finally{op.close();}}
test('watermark normalization validates and copies before asynchronous work',()=>{
 assert.equal(typeof normalizeWatermark,'function');
 const input={kind:'text',text:'<script>&',position:{x:0,y:.5}};const copy=normalizeWatermark(input);input.position.x=1;input.text='changed';assert.equal(copy.text,'<script>&');assert.equal(copy.position.x,0);assert.equal(copy.opacity,.25);assert.equal(copy.insetRatio,.02);assert.equal(copy.fontSizeRatio,.04);assert.equal(copy.color,'#000000');assert.ok(Object.isFrozen(copy.position));
 for(const value of [false,{}, {kind:'text',text:'ok',extra:1},{kind:'text',text:'ok',source:new Blob(['a'])},{kind:'text',text:''},{kind:'text',text:'  '},{kind:'text',text:'a'.repeat(257)},{kind:'text',text:'a\n'},{kind:'text',text:'\ud800'},{kind:'text',text:'\ufffe'},{kind:'text',text:'\uffff'},{kind:'text',text:'a\u202e'},{kind:'text',text:'ok',color:'red'},{kind:'text',text:'ok',position:{x:0,y:2}},{kind:'text',text:'ok',fontSizeRatio:0},{kind:'text',text:'ok',opacity:NaN},{kind:'text',text:'ok',insetRatio:.5},{kind:'image',source:'https://example.com/a.png'},{kind:'image',source:{size:10,type:'image/png'}}])assert.throws(()=>normalizeWatermark(value),{code:'INVALID_OPTIONS',stage:'output'});
 assert.equal(normalizeWatermark(null),null);assert.equal(normalizeWatermark(undefined),null);
});
test('actual ink metrics and intrinsic image ratio determine final viewport boxes',async()=>{
 const text=await prepare({kind:'text',text:'hello'});assert.deepEqual(text.box,{x:376,y:188,width:20,height:8});assert.equal(text.baseline.x,377);assert.equal(text.baseline.y,194);text.dispose();
 const image=await prepare({kind:'image',source:new Blob([pngBytes],{type:'image/png'})});assert.deepEqual(image.box,{x:356,y:176,width:40,height:20});image.dispose();
 await assert.rejects(prepare({kind:'text',text:'hi',fontSizeRatio:.001}),{code:'INVALID_OPTIONS'});
});
test('zero opacity validates but performs no acquisition or measuring',async()=>{
 const doc=documentStub();assert.equal(await prepare({kind:'text',text:'hello',opacity:0},doc),null);assert.equal(await prepare({kind:'image',source:new Blob([pngBytes],{type:'image/png'}),opacity:0},doc),null);assert.deepEqual(doc.counts,{reads:0,images:0,canvases:0});
 assert.throws(()=>normalizeWatermark({kind:'image',source:new Blob(['x'],{type:'image/svg+xml'}),opacity:0}),{code:'RESOURCE_UNVERIFIABLE'});
 assert.throws(()=>normalizeWatermark({kind:'image',source:new Blob([],{type:'image/png'}),opacity:0}),{code:'OUTPUT_LIMIT'});
});
test('image decode limits and failures return bounded public errors',async()=>{
 for(const [width,height] of [[8193,1],[8000,4001]]){const doc=documentStub();doc.defaultView.Image=class{naturalWidth=width;naturalHeight=height;async decode(){}removeAttribute(){}};await assert.rejects(prepare({kind:'image',source:new Blob([pngBytes],{type:'image/png'})},doc),{code:'OUTPUT_LIMIT',stage:'output'});}
 const doc=documentStub();doc.defaultView.Image=class{async decode(){if(!this.src.startsWith('data:image/svg+xml'))throw Error('private decode payload');}removeAttribute(){}};await assert.rejects(prepare({kind:'image',source:new Blob([pngBytes],{type:'image/png'})},doc),error=>error.code==='RESOURCE_FAILED'&&!error.message.includes('private'));
 const blocked=documentStub();blocked.defaultView.Image=class{async decode(){throw Error('private decode payload');}removeAttribute(){}};await assert.rejects(prepare({kind:'image',source:new Blob([pngBytes],{type:'image/png'})},blocked),error=>error.code==='UNSUPPORTED_ENVIRONMENT'&&error.stage==='output'&&!error.message.includes('private'));
 const broken=documentStub();broken.defaultView.FileReader=class{readAsDataURL(){throw Error('private file payload');}};
 await assert.rejects(prepare({kind:'image',source:new Blob([pngBytes],{type:'image/png'})},broken),error=>error.code==='RESOURCE_FAILED'&&!error.message.includes('private'));
});
test('pending image decode retains operation drain and cleans late image ownership',async()=>{
 let unblock,started,detached=0;const gate=new Promise(r=>unblock=r),entered=new Promise(r=>started=r),doc=documentStub();
 doc.defaultView.Image=class{naturalWidth=100;naturalHeight=50;async decode(){started();await gate;}removeAttribute(){detached++;}};
 const op=createOperation('output'),pending=prepareWatermark(normalizeWatermark({kind:'image',source:new Blob([pngBytes],{type:'image/png'})}),plan,doc,op);
 await entered;op.cancel();await assert.rejects(pending,{code:'ABORTED'});assert.ok(op.pending>0);unblock();await op.drained();assert.equal(detached,1);op.close();
});
