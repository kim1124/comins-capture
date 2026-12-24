import test from 'node:test';
import assert from 'node:assert/strict';
import {reversedOffsets} from '../../dist/output/raster-shadows.js';
test('only plain outer shadows get reversed vertical offsets',()=>{
 for(const [value,expected] of [['rgb(255, 0, 0) 0px 20px 0px 0px','rgb(255, 0, 0) 0px -20px 0px 0px'],['rgba(0, 0, 0, 0.5) 1px -2.5px 3px','rgba(0, 0, 0, 0.5) 1px 2.5px 3px'],['0px 4px red, color(srgb 1 0 0 / 0.5) -1px 0px 2px 0px','0px -4px red,color(srgb 1 0 0 / 0.5) -1px -0px 2px 0px']])assert.equal(reversedOffsets(value),expected);
 for(const value of ['rgb(255, 0, 0) 0px 20px 0px 4px','rgb(255, 0, 0) 0px 20px 0px 0px inset','red 0px 1px, red 0px 1px 0px 1px','red 1px'])assert.equal(reversedOffsets(value),undefined,value);
});
test('an uneven scale also applies to the offsets',()=>{
 assert.equal(reversedOffsets('rgb(255, 0, 0) -10px 20px 6px 0px',{x:.5,y:1}),'rgb(255, 0, 0) -5px -20px 6px 0px');
 assert.equal(reversedOffsets('red 3px -1.5em',{x:1,y:.25}),'red 3px 0.375em');
});
test('a failed shadow test is not remembered',async()=>{
 const {reversesShadows}=await import('../../dist/output/raster-shadows.js');
 const view=(decode,context)=>({createImageBitmap(){},Image:class{decode(){return decode();}removeAttribute(){}},OffscreenCanvas:class{getContext(){return context;}}});
 // The shadow is above the box: opaque at row 4, clear at row 20.
 const reversed={drawImage(){},getImageData:(_x,y)=>({data:[0,0,0,y===4?255:0]})};
 assert.equal(await reversesShadows(view(async()=>{throw Error('blocked');},reversed)),false);
 assert.equal(await reversesShadows(view(async()=>{},null)),false);
 assert.equal(await reversesShadows({}),false);
 assert.equal(await reversesShadows(view(async()=>{},{drawImage(){},getImageData:()=>({data:[0,0,0,0]})})),false);
 assert.equal(await reversesShadows(view(async()=>{},reversed)),true);
 assert.equal(await reversesShadows(view(async()=>{throw Error('blocked');},reversed)),true);
});
