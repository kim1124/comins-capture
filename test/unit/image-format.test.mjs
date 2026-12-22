import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createImageFormatSupply,imageFormatInputs} from '../../scripts/image-format-supply.mjs';
test('vendor classifier matches declared raster format and rejects mislabeled GIF',async()=>{
 const {imageMimeMatches}=await import('../../dist/output/vendor/image-format.js');
 const gif=Uint8Array.from(Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64'));
 assert.equal(imageMimeMatches(gif,'image/png'),false);assert.equal(imageMimeMatches(gif,'image/jpeg'),false);
 const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=','base64'));
 assert.equal(imageMimeMatches(png,'image/png'),true);assert.equal(imageMimeMatches(png,'image/webp'),false);
 assert.equal(imageMimeMatches(new Uint8Array([0,1,2]),'image/png'),false);
 const code=await readFile('dist/output/vendor/image-format.js','utf8');assert.doesNotMatch(code,/from ['"]magic-bytes/);
});
test('image-format supply rejects changed code or legal inputs and matches generated runtime',async()=>{
 const files=Object.fromEntries(await Promise.all(Object.keys(imageFormatInputs).map(async path=>[path,await readFile(`node_modules/magic-bytes.js/${path}`,'utf8')])));
 const expected=createImageFormatSupply(files,'1.13.1');
 assert.equal(await readFile('dist/output/vendor/image-format.js','utf8'),expected.code);
 assert.equal(await readFile('dist/output/vendor/LICENSE','utf8'),expected.license);
 for(const path of ['dist/index.js','LICENSE'])assert.throws(()=>createImageFormatSupply({...files,[path]:files[path]+' '},'1.13.1'));
 assert.throws(()=>createImageFormatSupply(files,'1.13.2'));
});
