import {readFile} from 'node:fs/promises';
import {createEngineSupply,validateEngineSupply} from './engine-supply.mjs';
import {createImageFormatSupply,imageFormatInputs} from './image-format-supply.mjs';
const expected=new Map([['@zumer/snapdom','MIT'],['typescript','Apache-2.0'],['magic-bytes.js','MIT']]);
const lock=JSON.parse(await readFile(new URL('../package-lock.json',import.meta.url)));
for(const [path,pkg] of Object.entries(lock.packages)){
 if(!path)continue;
 const name=path.replace(/^node_modules\//,'');
 if(!expected.has(name)||pkg.license!==expected.get(name))throw Error('LICENSE_REVIEW_REQUIRED');
 const manifest=JSON.parse(await readFile(new URL(`../${path}/package.json`,import.meta.url)));
 if(manifest.license!==pkg.license)throw Error('LICENSE_METADATA_MISMATCH');
 console.log(`${name}@${pkg.version}: ${pkg.license}; ${name==='typescript'?'development-only, not bundled':'build input, bundled as an internal runtime component'}`);
}
const root=new URL('../',import.meta.url),load=path=>readFile(new URL(path,root),'utf8');
const inputManifest=JSON.parse(await load('node_modules/@zumer/snapdom/package.json'));
const expectedEngine=createEngineSupply(await load('node_modules/@zumer/snapdom/dist/snapdom.mjs'),await load('node_modules/@zumer/snapdom/LICENSE'),inputManifest.version);
validateEngineSupply({
 code:await load('dist/engine/vendor/snapdom.mjs'),license:await load('dist/engine/vendor/LICENSE'),
 provenance:JSON.parse(await load('dist/engine/vendor/provenance.json')),
 notices:await load('THIRD_PARTY_NOTICES.md'),packageFiles:JSON.parse(await load('package.json')).files,
},expectedEngine);
await load('dist/engine/snapdom-extension.js');
console.log('Modified engine source, distribution and legal notice verified.');
const classifierManifest=JSON.parse(await load('node_modules/magic-bytes.js/package.json'));
const classifierFiles=Object.fromEntries(await Promise.all(Object.keys(imageFormatInputs).map(async path=>[path,await load(`node_modules/magic-bytes.js/${path}`)])));
const classifier=createImageFormatSupply(classifierFiles,classifierManifest.version);
if(await load('dist/output/vendor/image-format.js')!==classifier.code||await load('dist/output/vendor/LICENSE')!==classifier.license||await load('dist/output/vendor/provenance.json')!==JSON.stringify(classifier.provenance,null,2)+'\n'||!(await load('THIRD_PARTY_NOTICES.md')).includes('magic-bytes.js 1.13.1'))throw Error('IMAGE_FORMAT_SUPPLY_MISMATCH');
console.log('Image-format classifier source, distribution and legal notice verified.');
