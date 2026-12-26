import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
test('package root imports without a browser or eager engine execution',async()=>{
 const api=await import('comins-capture');assert.equal(typeof api.paperSize,'function');assert.equal(typeof api.capture,'function');assert.equal(typeof api.CaptureError,'function');
 assert.equal(typeof globalThis.document,'undefined');
});
test('public declaration and engine contract do not expose SnapDOM types',async()=>{
 for(const p of ['dist/index.d.ts','dist/types.d.ts','dist/engine/contract.d.ts'])assert.doesNotMatch(await readFile(p,'utf8'),/@zumer|Snapdom|CaptureContext/);
});

test('package keeps 0.0.3 metadata without adding deep exports',async()=>{
 const manifest=JSON.parse(await readFile('package.json','utf8'));
 assert.equal(manifest.name,'comins-capture');assert.equal(manifest.version,'0.0.3');
 assert.equal(manifest.private,false);assert.deepEqual(manifest.publishConfig,{access:'public'});
 assert.deepEqual(Object.keys(manifest.exports),['.']);
 assert.equal(manifest.repository.url,'git+https://github.com/kim1124/comins-capture.git');
});

test('installing the package adds no other packages or Node version limits',async()=>{
 const manifest=JSON.parse(await readFile('package.json','utf8'));
 for(const key of ['dependencies','optionalDependencies','peerDependencies','bundleDependencies','engines'])assert.equal(manifest[key],undefined);
});

// 압축된 엔진 문자열의 import를 오인하지 않도록 구문 트리로 검사한다.
function externalImports(filePath,text){
 const name=filePath.replaceAll('\\','/');
 const found=[],file=ts.createSourceFile(name,text,ts.ScriptTarget.ES2022,true);
 const own=target=>ts.isStringLiteralLike(target)&&/^\.\.?\//.test(target.text)&&!path.posix.join(path.posix.dirname(name),target.text).startsWith('..');
 for(const reference of file.typeReferenceDirectives)found.push(reference.fileName);
 (function visit(node){
  const target=(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))?node.moduleSpecifier:
   ts.isCallExpression(node)&&(node.expression.kind===ts.SyntaxKind.ImportKeyword||node.expression.getText()==='require')?node.arguments[0]:
   ts.isExternalModuleReference(node)?node.expression:
   ts.isModuleDeclaration(node)&&ts.isStringLiteral(node.name)?node.name:
   ts.isImportTypeNode(node)?node.argument.literal:undefined;
  if(target&&!own(target))found.push(target.getText());
  ts.forEachChild(node,visit);
 })(file);
 return found;
}
test('distributed code imports only its own files',async()=>{
 assert.equal(externalImports('x.js',"import 'a';export * from 'b';import('c');import(d);require('e');import '../f.js';import './g.js'").length,6);
 assert.deepEqual(externalImports('a\\b\\x.js',"import '../y.js'"),[]);
 assert.equal(externalImports('a/x.d.ts',"/// <reference types=\"a\" />\nimport type {B} from 'b';import C=require('c');declare module 'd'{}type E=import('e').E;type F=typeof import('f');type G=import('../g.js').G;").length,6);
 const files=(await readdir('dist',{recursive:true})).filter(f=>/\.(?:[cm]?js|d\.[cm]?ts)$/.test(f));assert.ok(files.length>20);
 for(const file of files)assert.deepEqual(externalImports(file,await readFile(`dist/${file}`,'utf8')),[],file);
});

test('public capture rejects invalid targets with typed errors',async()=>{
 const api=await import('comins-capture');
 assert.equal(typeof api.capture,'function');
 await assert.rejects(api.capture(null),e=>e instanceof api.CaptureError&&e.code==='INVALID_TARGET');
 assert.throws(()=>import.meta.resolve('comins-capture/dist/core/dom.js'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
});
