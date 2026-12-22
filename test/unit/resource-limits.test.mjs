import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveResources} from '../../dist/resources/resolve.js';
import {createOperation} from '../../dist/lifecycle/operation.js';
const entry=(n,url='/image',extra={})=>({resourceRef:`r${n}`,kind:'image',url,dependsOn:[],...extra});
async function run(entries,options,op=createOperation('prepare')){try{return await resolveResources(entries,'https://source.invalid',options,op);}finally{op.close();}}
test('Content-Length rejects oversize before pulling and cancels body',async()=>{
 let pulls=0,cancelled=0;
 const body=new ReadableStream({pull(){pulls++;},cancel(){cancelled++;}},{highWaterMark:0});
 await assert.rejects(run([entry(0)],{network:'same-origin',fetch:async()=>new Response(body,{headers:{'content-length':'16000001'}})}),{code:'OUTPUT_LIMIT'});
 assert.equal(pulls,0);assert.equal(cancelled,1);
});
test('unknown or understated lengths stop at streamed limit and cancel unread bytes',async()=>{
 for(const length of [null,'1']){let pulls=0,cancelled=0;
 const body=new ReadableStream({pull(c){pulls++;c.enqueue(new Uint8Array(8_000_001));},cancel(){cancelled++;}},{highWaterMark:0});
 await assert.rejects(run([entry(0)],{network:'same-origin',fetch:async()=>new Response(body,{headers:length?{'content-length':length}:{}})}),{code:'OUTPUT_LIMIT'});
 assert.equal(pulls,2);assert.equal(cancelled,1);
 }
});
test('cached bytes still count per reference, accepting exact 64MB and rejecting the next reference',async()=>{
 const bytes=new Blob([new Uint8Array(16_000_000)]);let calls=0;
 const options={resolve:async()=>{calls++;return bytes;}};
 const resolved=await run(Array.from({length:4},(_,i)=>entry(i)),options);resolved.dispose();assert.equal(calls,1);
 await assert.rejects(run(Array.from({length:5},(_,i)=>entry(i)),options),{code:'OUTPUT_LIMIT'});assert.equal(calls,2);
});
test('remaining aggregate budget stops a new response before its complete body',async()=>{
 let pulls=0,cancelled=0;
 const entries=Array.from({length:4},(_,i)=>entry(i,'/cached',{memory:new Blob([new Uint8Array(15_999_999)])}));entries.push(entry(4,'/new'));
 const body=new ReadableStream({pull(c){pulls++;c.enqueue(new Uint8Array(5));},cancel(){cancelled++;}},{highWaterMark:0});
 await assert.rejects(run(entries,{network:'same-origin',fetch:async()=>new Response(body)}),{code:'OUTPUT_LIMIT'});assert.equal(pulls,1);assert.equal(cancelled,1);
});
test('oversize memory and resolver Blobs are rejected before preparation',async()=>{
 const bytes=new Blob([new Uint8Array(16_000_001)]);
 await assert.rejects(run([entry(0,'/image',{memory:bytes})],{}),{code:'OUTPUT_LIMIT'});
 await assert.rejects(run([entry(0)],{resolve:async()=>bytes}),{code:'OUTPUT_LIMIT'});
});
test('abort cancels a pending stream read and drains without awaiting another chunk',async()=>{
 let entered,cancelled=0;const started=new Promise(r=>entered=r),op=createOperation('prepare');
 const body=new ReadableStream({pull(){entered();},cancel(){cancelled++;}},{highWaterMark:0});
 const pending=run([entry(0)],{network:'same-origin',fetch:async()=>new Response(body)},op);
 await started;op.cancel();await assert.rejects(pending,{code:'ABORTED'});await op.drained();assert.equal(cancelled,1);
});

test('empty chunks before valid bytes do not count as an empty response',async()=>{
 const body=new ReadableStream({start(c){c.enqueue(new Uint8Array());c.enqueue(new Uint8Array([1]));c.close();}});
 const resources=await run([entry(0)],{network:'same-origin',fetch:async()=>new Response(body)});assert.equal(resources.get('r0').size,1);resources.dispose();
});

test('manifest multiplicity counts repeat DOM references before decoding or reading large streams',async()=>{
 const bytes=new Blob([new Uint8Array(16_000_000)]);
 const repeated=references=>[entry(0,'/shared',{references})];
 const ok=await run(repeated(4),{resolve:async()=>bytes});ok.dispose();
 await assert.rejects(run(repeated(5),{resolve:async()=>bytes}),{code:'OUTPUT_LIMIT',stage:'prepare'});
 let pulls=0,cancelled=0;
 const body=new ReadableStream({pull(){pulls++;},cancel(){cancelled++;}},{highWaterMark:0});
 await assert.rejects(run(repeated(5),{network:'same-origin',fetch:async()=>new Response(body,{headers:{'content-length':'12800001'}})}),{code:'OUTPUT_LIMIT',stage:'prepare'});
 assert.equal(pulls,0);assert.equal(cancelled,1);
});

test('a spent aggregate budget rejects before asking a resolver or the network',async()=>{
 let calls=0;const full=Array.from({length:4},(_,i)=>entry(i,'/cached',{memory:new Blob([new Uint8Array(16_000_000)])}));full.push(entry(4,'/new'));
 for(const options of [{resolve:async()=>{calls++;}},{network:'same-origin',fetch:async()=>{calls++;return new Response('x');}},{}])await assert.rejects(run(full,options),{code:'OUTPUT_LIMIT',stage:'prepare'});
 assert.equal(calls,0);
});
