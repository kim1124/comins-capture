import test from 'node:test';
import assert from 'node:assert/strict';
import {createSnapshot} from '../../dist/core/snapshot.js';
const artifact=Object.freeze({svg:'verified original',sourceSize:Object.freeze({width:640,height:420})});
function fixture(renderer={}){const calls=[];const engine={serialize(a,plan,mark){calls.push({a,plan,mark});return mark?'marked':'clean';},async render(a,op,plan,mark){calls.push({a,plan,mark});return {width:plan.outputSize.width,height:plan.outputSize.height,toBlob(cb,mime){cb(new Blob(['raster'],{type:mime}));}};},async prepareWatermark(input,plan){return input&&input.opacity>0?{box:Object.freeze({x:1,y:2,width:30,height:10}),dispose(){calls.push('cleanup');}}:null;},...renderer};return {calls,snapshot:createSnapshot(artifact,engine,{sourceRect:{x:0,y:0,width:640,height:420},capturedDpr:2},()=>{})};}
test('output transforms are per-operation and preserve no-feature metadata shape',async()=>{
 const {snapshot,calls}=fixture();try{
 const clean=await snapshot.toSvg(),crop={x:10.25,y:20.5,width:100.5,height:50.25};
 const marked=await snapshot.toSvg({crop,watermark:{kind:'text',text:'<>&'}});assert.equal(marked.value,'marked');assert.deepEqual(marked.meta.cropRect,crop);assert.deepEqual(marked.meta.watermarkRect,{x:1,y:2,width:30,height:10});assert.deepEqual(marked.meta.sourceRect,clean.meta.sourceRect);
 for(const watermark of [undefined,null,{kind:'text',text:'hello',opacity:0}]){const out=await snapshot.toSvg({watermark});assert.equal(out.value,clean.value);assert.deepEqual(Object.keys(out.meta),Object.keys(clean.meta));}
 assert.equal(calls.filter(c=>c==='cleanup').length,1);
 for(const method of ['toCanvas','toBlob']){const out=await snapshot[method]({crop,watermark:{kind:'text',text:'hello'}});assert.deepEqual(out.meta.cropRect,crop);assert.ok(out.meta.watermarkRect);}
 const svg=await snapshot.toBlob({format:'svg',crop,watermark:{kind:'text',text:'hello'}});assert.equal(await svg.value.text(),'marked');
 }finally{snapshot.dispose();}
});
test('input position and crop are copied before delayed prepare; BUSY persists',async()=>{
 let unblock;const gate=new Promise(resolve=>{unblock=resolve;});let seen;
 const {snapshot}=fixture({async prepareWatermark(input,plan){await gate;seen={input,plan};return null;}});
 const options={crop:{x:1,y:2,width:100,height:50},watermark:{kind:'text',text:'before',position:{x:0,y:0}}};
 const pending=snapshot.toSvg(options);options.crop.x=50;options.watermark.position.x=1;options.watermark.text='after';
 await assert.rejects(snapshot.toSvg(),{code:'BUSY'});unblock();await pending;
 assert.equal(seen.input.position.x,0);assert.equal(seen.input.text,'before');assert.equal(seen.plan.cropRect.x,1);snapshot.dispose();
});
