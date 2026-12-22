import {createHash} from 'node:crypto';
export const imageFormatInputs=Object.freeze({
 'dist/index.js':'8f308e935c40b0805b5fd41f6a208ff298577f5b6c35719343c33846971ac2c8',
 'dist/model/pattern-tree.js':'39c1b84bd0adcf83943de4fe980e95af675b8eec2fe13c0fb9dedfe3984fd24e',
 'dist/model/toHex.js':'aaf691884cddb48b8b6f8a8e8c5383fdf7490699f8a156ad0ebd9e76d8034fc2',
 'dist/model/tree.js':'1edbe1ed862bfa48c139c11b9b6f9ffb2d40bfbbf369e82709648095217f039a',
 LICENSE:'9eafa31f3f1a41e02a12823a7d2c7773dfeb80e6095558bda5d609b28fd5303e',
});
const digest=value=>createHash('sha256').update(value).digest('hex');
/** Enclose unmodified CommonJS modules in static factories; no file-type parser is authored here. */
export function createImageFormatSupply(files,version){
 if(version!=='1.13.1'||Object.entries(imageFormatInputs).some(([path,hash])=>typeof files[path]!=='string'||digest(files[path])!==hash))throw Error('IMAGE_FORMAT_INPUT_CHANGED');
 const ids={'dist/model/toHex.js':'toHex','dist/model/tree.js':'tree','dist/model/pattern-tree.js':'pattern-tree','dist/index.js':'index'};
 const factories=Object.entries(ids).map(([path,id])=>`${JSON.stringify(id)}:(module,exports,require)=>{\n${files[path]}\n}`).join(',\n');
 const code=`// magic-bytes.js 1.13.1 MIT. Original modules enclosed unchanged. See LICENSE and provenance.json.\nconst modules={${factories}};\nconst links={index:{'./model/pattern-tree':'pattern-tree','./model/toHex':'toHex'},'pattern-tree':{'./toHex':'toHex','./tree':'tree'}};\nconst cache=Object.create(null);\nfunction load(id){if(cache[id])return cache[id].exports;const module={exports:{}};cache[id]=module;modules[id](module,module.exports,key=>{const target=links[id]?.[key];if(!target)throw Error('IMAGE_FORMAT_MODULE');return load(target);});return module.exports;}\nconst classify=load('index').filetypeinfo;\nexport function imageMimeMatches(bytes,mime){return ['image/png','image/jpeg','image/webp'].includes(mime)&&classify(bytes).some(info=>info.mime===mime);}\n`;
 return {code,license:files.LICENSE,provenance:{component:'magic-bytes.js',version,source:'https://registry.npmjs.org/magic-bytes.js/-/magic-bytes.js-1.13.1.tgz',license:'MIT',inputs:imageFormatInputs,generatedSha256:digest(code),modifications:'Unmodified runtime modules enclosed in static CommonJS factories and exposed through a private ESM predicate. Test modules and registration API are not exported.'}};
}
