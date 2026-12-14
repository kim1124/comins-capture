import test from 'node:test';
import assert from 'node:assert/strict';

test('capture exclusion validates and copies selector lists without DOM access',async()=>{
 const {exclusionOptions}=await import('../../dist/dom/exclude.js');
 assert.equal(exclusionOptions(undefined),undefined);
 const input=['.toolbar','[data-export="omit"]'],copy=exclusionOptions(input);
 input[0]='.changed';assert.deepEqual(copy,['.toolbar','[data-export="omit"]']);
 assert.ok(Object.isFrozen(copy));assert.deepEqual(exclusionOptions([]),[]);
 for(const invalid of [null,'.toolbar',()=>true,{},[null],[''],['  '],[1],Array(33).fill('.x'),['x'.repeat(513)]]){
  assert.throws(()=>exclusionOptions(invalid),error=>error.code==='INVALID_OPTIONS'&&error.stage==='prepare');
 }
});
