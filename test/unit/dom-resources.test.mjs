import test from 'node:test';
import assert from 'node:assert/strict';
const m=await import('../../dist/resources/css.js').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e;});
test('CSS resource traversal accounts for each URL and leaves quoted text alone',()=>{
 assert.equal(typeof m.mapCssUrls,'function');const urls=[];
 const result=m.mapCssUrls('background:linear-gradient(red,blue),url("/a"),URL(/b);content:"url(/text)";',u=>{urls.push(u);return 'data:image/png;base64,AAAA';});
 assert.deepEqual(urls,['/a','/b']);assert.equal(result.includes('/a'),false);assert.ok(result.includes('"url(/text)"'));
});
test('CSS uncertainty rejects rather than silently retaining a hidden fetch',()=>{
 assert.equal(typeof m.mapCssUrls,'function');
 for(const input of ['u\\72l(/x)','@import "/x"','image-set("/x" 1x)','image("/x")','src("/x")','var(--asset)','url(/*x*/ /x)','url("/x"','behavior:url(/x)'])assert.throws(()=>m.mapCssUrls(input,u=>u),input);
 assert.throws(()=>m.mapCssUrls('url(/unknown)',()=>{throw Error('unregistered');}));
 assert.equal(m.mapCssUrls('scroll-behavior:auto;transform:translate(1px,2px)',u=>u),'scroll-behavior:auto;transform:translate(1px,2px)');
});

test('string contents are inert while escapes, comments and declarations outside strings still reject',()=>{
 const keep=u=>{throw Error('unexpected URL '+u);};
 for(const css of ['content:"a\\a b";','content:"\\"";','quotes:"\\"" "\'";','content:"/* a */";','content:";--a:url(/x)";','content:"\\\\";'])assert.equal(m.mapCssUrls(css,keep),css);
 for(const css of ['content:"a\\"','content:"a\nb"','content:"a\\\nb"','content:"\\\\";u\\72l(/x)','content:"\\"";--a:1','content:"a" /* b */','--a:1','a{--b:1}','a{b{color:red}--x:1}','color:red; behavior :x','-moz-binding:x','url("/a\\62")','url(/a\\62)','url("/a\nb")','a\\'])assert.throws(()=>m.mapCssUrls(css,u=>u),{code:'UNSUPPORTED_CONTENT'},css);
 const urls=[];m.mapCssUrls('content:"\\"url(/no)";background:url(/yes)',u=>{urls.push(u);return u;});assert.deepEqual(urls,['/yes']);
});

test('an SVG above the character limit reports OUTPUT_LIMIT before parsing',async()=>{
 const {verifySvg}=await import('../../dist/output/verify-svg.js');
 assert.throws(()=>verifySvg('x'.repeat(32_000_001),{defaultView:{}},new Map(),new Set(),[]),{code:'OUTPUT_LIMIT',stage:'capture'});
});
