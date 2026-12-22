import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotId} from '../../dist/core/capture.js';
test('HTTP fallback generates UUID v4 using getRandomValues',()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto');let calls=0;
 Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues(bytes){calls++;bytes.fill(255);return bytes;}}});
 try{assert.equal(snapshotId(),'ffffffff-ffff-4fff-bfff-ffffffffffff');assert.equal(calls,1);}finally{Object.defineProperty(globalThis,'crypto',descriptor);}
});
