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

test('exclusion groups nested members without pairwise contains scans',async()=>{
 const {excludedBoxes}=await import('../../dist/dom/exclude.js');
 const style={display:'block',position:'static',overflowX:'hidden',overflowY:'hidden',zoom:'1',writingMode:'horizontal-tb',columnCount:'auto',columnWidth:'auto',getPropertyValue:key=>key.startsWith('margin-')?'0px':'none'};
 const root={parentElement:null,classList:[],matches:()=>false,ownerDocument:{defaultView:{getComputedStyle:()=>style}}};
 const elements=Array.from({length:4000},()=>({parentElement:root,classList:[],contains(){throw Error('pairwise scan');}}));
 const descendant={parentElement:elements[0],classList:[],contains(){throw Error('pairwise scan');}};
 const nodes=[{element:root,ref:'n0',rect:[0,0,100,100]},...elements.flatMap((element,i)=>[{element,ref:`n${i+1}`,rect:[0,0,1,1]},...(i===0?[{element:descendant,ref:'nested',rect:[0,0,1,1]}]:[])])];
 root.querySelectorAll=()=>[...elements,descendant];
 const boxes=excludedBoxes(root,nodes,['.omit']);assert.equal(boxes.length,4000);assert.deepEqual([...boxes[0].refs],['n1','nested']);assert.equal(boxes[3999].refs.size,1);
});

for(const count of [1000,4000])test(`exclusion visits shared ancestors and SVG identity once for ${count} boxes`,async()=>{
 const {excludedBoxes}=await import('../../dist/dom/exclude.js');
 const {verifiedDomText}=await import('../../dist/core/dom.js');
 let reads=0,queries=0;
 const style={display:'block',position:'static',overflowX:'hidden',overflowY:'hidden',zoom:'1',writingMode:'horizontal-tb',columnCount:'auto',columnWidth:'auto',getPropertyValue:key=>key.startsWith('margin-')?'0px':'none'};
 const root={parentElement:null,classList:[],matches:()=>false,ownerDocument:{defaultView:{getComputedStyle(){reads++;return style;}}}};
 const all=[root];
 for(let i=0;i<100;i++)all.push({parentElement:all.at(-1),classList:[]});
 const parent=all.at(-1),children=Array.from({length:count},()=>({parentElement:parent,classList:[]}));
 root.querySelectorAll=()=>children;
 const nodes=[...all,...children].map((element,i)=>({element,ref:'n'+i,rect:[0,0,1,1]}));
 assert.equal(excludedBoxes(root,nodes,['.omit']).length,count);
 assert.ok(reads<=nodes.length,`style reads: ${reads}`);
 const leaves=nodes.map(({ref})=>({getAttribute:()=>ref}));
 const parsed={querySelectorAll(){queries++;return leaves;}};
 assert.deepEqual(verifiedDomText({nodes},parsed,new Map()),[]);
 assert.equal(queries,1);
});
