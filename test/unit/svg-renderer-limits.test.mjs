import test from 'node:test';
import assert from 'node:assert/strict';
import {createSvgRenderer} from '../../dist/output/svg-renderer.js';

// One output pixel would need more source than a canvas holds.
for(const sourceSize of [{width:4_000_000,height:1},{width:900_000,height:900_000}]){
 test(`source Canvas limit precedes native allocation for ${sourceSize.width}x${sourceSize.height}`,async()=>{
  let images=0,canvases=0;
  const root={},wrapper={namespaceURI:'http://www.w3.org/1999/xhtml',localName:'div'},object={parentElement:root,children:[wrapper]};root.querySelector=()=>object;
  const doc={defaultView:{CSS:{supports:()=>true},DOMParser:class{parseFromString(){return {documentElement:root};}},Image:class{constructor(){images++;throw Error('Image allocation should not occur');}}},createElement(){canvases++;throw Error('Canvas allocation should not occur');}};
  const size={width:100,height:1},scale=Math.min(size.width/sourceSize.width,size.height/sourceSize.height);
  const plan={outputSize:size,cropRect:{x:0,y:0,...sourceSize},clipRect:{x:0,y:0,...size},drawRect:{x:0,y:0,width:sourceSize.width*scale,height:sourceSize.height*scale},contentRect:{x:0,y:0,...size},scaleX:scale,scaleY:scale,unit:'px',background:null};
  await assert.rejects(createSvgRenderer(doc).render({svg:'',sourceSize},{signal:new AbortController().signal,checkpoint(){}},plan),{code:'OUTPUT_LIMIT',stage:'output'});
  assert.equal(images,0);assert.equal(canvases,0);
 });
}
test('same-size moved crop cannot take original SVG fastpath',()=>{
 let parsed=0;const renderer=createSvgRenderer({defaultView:{DOMParser:class{parseFromString(){parsed++;throw new Error('compose reached');}}}});
 const sourceSize={width:10,height:10},rect={x:0,y:0,...sourceSize};
 const plan={outputSize:sourceSize,cropRect:{x:1,y:0,width:9,height:10},clipRect:rect,drawRect:rect,contentRect:rect,scaleX:10/9,scaleY:1,unit:'css-px',background:null};
 assert.throws(()=>renderer.serialize({svg:'original',sourceSize},plan),/compose reached/);assert.equal(parsed,1);
});
test('cropped shrinking checks its source areas before allocation',async()=>{
 let images=0,canvases=0;
 const doc={defaultView:{CSS:{supports:()=>true},DOMParser:class{parseFromString(){return {documentElement:{querySelector(){return null;}}};}},Image:class{constructor(){images++;throw Error('unexpected allocation');}}},createElement(){canvases++;throw Error('unexpected allocation');}};
 const plan={outputSize:{width:200,height:100},cropRect:{x:10,y:10,width:4_000_000,height:200},clipRect:{x:0,y:0,width:200,height:100},drawRect:{x:0,y:0,width:200,height:100},contentRect:{x:0,y:0,width:200,height:100},scaleX:200/4_000_000,scaleY:.5,unit:'px',background:null};
 await assert.rejects(createSvgRenderer(doc).render({svg:'',sourceSize:{width:4_000_100,height:400}},{checkpoint(){}},plan),{code:'OUTPUT_LIMIT',stage:'output'});assert.equal(images,0);assert.equal(canvases,0);
});

test('source areas cover the output once, overlap in the source and fit a canvas',async()=>{
 const {sourceTiles,fitsCanvas}=await import('../../dist/output/tiles.js'),{planLayout}=await import('../../dist/geometry/layout.js');
 for(const [source,options] of [[{width:200,height:9000},{size:{kind:'scale',value:.5}}],[{width:9000.5,height:9000.25},{size:{kind:'scale',value:.37}}],[{width:6000,height:6000},{size:{kind:'scale',value:.05}}],
  [{width:300,height:40_000},{size:{kind:'pixels',width:500,height:500},fit:'cover'}],[{width:9000,height:300},{size:{kind:'pixels',width:400,height:700},fit:'contain',align:{x:0,y:.3}}],[{width:200,height:100_000},{size:{kind:'pixels',width:1,height:100}}],[{width:6400,height:12_000},{size:{kind:'pixels',width:1,height:12},fit:'stretch'}],[{width:12_000,height:6400},{size:{kind:'pixels',width:12,height:1},fit:'stretch'}],[{width:6400,height:300_000},{size:{kind:'scale',value:.01}}],[{width:300_000,height:6400},{size:{kind:'scale',value:.01}}],[{width:200,height:20_000},{crop:{x:10.5,y:9000.25,width:150,height:10_000},size:{kind:'scale',value:.4}}]]){
  const plan=planLayout(source,options,'raster'),tiles=sourceTiles(plan,source);
  const left=Math.floor(Math.max(plan.clipRect.x,plan.drawRect.x)),top=Math.floor(Math.max(plan.clipRect.y,plan.drawRect.y)),right=Math.ceil(plan.contentRect.x+plan.contentRect.width),bottom=Math.ceil(plan.contentRect.y+plan.contentRect.height);
  assert.equal(tiles.reduce((sum,{output})=>sum+output.width*output.height,0),(right-left)*(bottom-top));
  for(const {output,source:area} of tiles){
   assert.ok(fitsCanvas(area));assert.ok(area.x%64===0&&area.y%64===0&&area.x>=0&&area.y>=0&&area.x+area.width<=Math.ceil(source.width)&&area.y+area.height<=Math.ceil(source.height));
   for(const [at,size,scale] of [['x','width',plan.scaleX],['y','height',plan.scaleY]]){
    const from=plan.cropRect[at]+(output[at]-plan.drawRect[at])/scale,to=from+output[size]/scale,low=plan.cropRect[at],high=low+plan.cropRect[size];
    assert.ok(area[at]<=Math.max(0,Math.max(low,from)-64)&&area[at]+area[size]>=Math.min(source[size],Math.min(high,to)+64)-1e-6,JSON.stringify({output,area}));
   }
  }
 }
 // A small crop of a large source needs one area.
 assert.equal(sourceTiles(planLayout({width:200,height:20_000},{crop:{x:0,y:15_000,width:200,height:400},size:{kind:'scale',value:.5}},'raster'),{width:200,height:20_000}).length,1);
});
