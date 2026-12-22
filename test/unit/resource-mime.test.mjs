import test from 'node:test';
import assert from 'node:assert/strict';
import {resourceMime} from '../../dist/resources/mime.js';
const bytes=hex=>Uint8Array.from(Buffer.from(hex,'hex')),none=new Uint8Array();
test('MIME parameters and case do not reject an accepted resource type',()=>{
 assert.equal(resourceMime('image','image/PNG; charset=utf-8',bytes('89504e470d0a1a0a')),'image/png');
 assert.equal(resourceMime('font','font/woff2;charset=binary',none),'font/woff2');
});
test('unspecific font types require a known signature',()=>{
 for(const [hex,type] of [['774f4632','font/woff2'],['774f4646','font/woff'],['4f54544f','font/otf'],['00010000','font/ttf'],['74727565','font/ttf']]){
  assert.equal(resourceMime('font','application/octet-stream',bytes(hex)),type);
  assert.equal(resourceMime('font','application/x-font-ttf',bytes(hex)),type);
 }
 for(const hex of ['','774f46','3c68746d','74746366'])assert.equal(resourceMime('font','application/octet-stream',bytes(hex)),undefined);
});
test('other declared types stay rejected regardless of bytes',()=>{
 for(const type of ['','text/html','image/svg+xml','image/gif','application/octet-stream'])assert.equal(resourceMime('image',type,bytes('89504e47')),undefined,type);
 for(const type of ['','text/html','image/png'])assert.equal(resourceMime('font',type,bytes('774f4632')),undefined,type);
});

test('image bytes must match the declared accepted type',()=>{
 for(const [type,hex] of [['image/png','89504e470d0a1a0a'],['image/jpeg','ffd8ffe0'],['image/webp','524946460000000057454250']])assert.equal(resourceMime('image',type,bytes(hex)),type);
 for(const [type,hex] of [['image/png','474946383961'],['image/png','3c737667'],['image/jpeg','89504e470d0a1a0a'],['image/png','']])assert.equal(resourceMime('image',type,bytes(hex)),undefined,type+hex);
});
