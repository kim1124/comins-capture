import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWatermark,appendWatermark} from '../../dist/output/watermark.js';
test('watermark accepts no URL, CSS, SVG or markup channel',()=>{
 for(const source of ['https://example.com/a.png','data:image/png;base64,AA==','blob:https://example.com/a',new Blob(['<svg/>'],{type:'image/svg+xml'})])assert.throws(()=>normalizeWatermark({kind:'image',source}));
 for(const option of [{kind:'text',text:'hello',color:'url(https://example.com/x)'},{kind:'text',text:'hi',fontFamily:'url(x)'},{kind:'image',source:new Blob(['x'],{type:'image/png'}),onload:'alert(1)'}])assert.throws(()=>normalizeWatermark(option),{code:'INVALID_OPTIONS'});
 const nodes=[],doc={createElementNS(ns,name){const node={ns,name,attrs:{},children:[],setAttribute(key,value){this.attrs[key]=value;},append(child){this.children.push(child);}};nodes.push(node);return node;}};
 const root={append(node){this.child=node;}};appendWatermark(root,{kind:'text',text:'<script>&',opacity:.25,box:{x:0,y:0,width:20,height:10},fontSize:12,color:'#000',baseline:{x:1,y:8}},doc);
 assert.deepEqual(nodes.map(n=>n.name),['g','text']);assert.equal(nodes[1].textContent,'<script>&');assert.equal(nodes[1].attrs['font-family'],'sans-serif');assert.ok(!Object.hasOwn(nodes[1].attrs,'href'));assert.match(nodes[1].attrs.style??'',/white-space:pre!important/);assert.match(nodes[1].attrs.style??'',/font-weight:400!important/);
});
