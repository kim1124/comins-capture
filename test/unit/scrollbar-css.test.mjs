import test from 'node:test';
import assert from 'node:assert/strict';
import {scrollbarHosts,collectScrollbarCss} from '../../dist/engine/scrollbar-css.js';
const style=(selectorText,cssText=selectorText+'{background:red}')=>({type:1,selectorText,cssText});
const collect=(rules,nodes=[{matches:s=>s==='.target'}])=>collectScrollbarCss({ownerDocument:{styleSheets:[{cssRules:rules}]}},nodes,()=>{});
test('selector lists split only at top level; uncertain syntax remains unknown',()=>{
 assert.deepEqual(scrollbarHosts('.a::-webkit-scrollbar, [data-x="a,b"]::-webkit-scrollbar-corner'),['.a','[data-x="a,b"]']);
 assert.deepEqual(scrollbarHosts('.a ::-webkit-scrollbar'),['.a *']);
 assert.deepEqual(scrollbarHosts('::-webkit-scrollbar'),['*']);
 for(const host of ['.a\\,b','.\\[\\&\\:\\:-webkit-scrollbar\\]\\:w-2','.\\31 a','.\\31 ','.a\\>'])assert.deepEqual(scrollbarHosts(host+'::-webkit-scrollbar'),[host]);
 for(const selector of ['.a::-webkit-scrollbar:unknown',':is(.a,.b)::-webkit-scrollbar','.a:hover::-webkit-scrollbar','.a::before, .b::-webkit-scrollbar','[x="a,b"::-webkit-scrollbar','.a/* comment, */::-webkit-scrollbar','.a\\::-webkit-scrollbar',':is(::-webkit-scrollbar)'])assert.equal(scrollbarHosts(selector),undefined,selector);
});
test('unrelated CSS is removed; mixed, unknown and throwing matches preserve entire rule',()=>{
 assert.equal(collect([style('.else::-webkit-scrollbar-corner','unsafe')]),'');
 assert.equal(collect([style('.else::-webkit-scrollbar, .target::-webkit-scrollbar','mixed')]),'mixed');
 assert.equal(collect([style('.else::-webkit-scrollbar:unknown','unknown')]),'unknown');
 assert.equal(collect([style('.else::-webkit-scrollbar','throw')],[{matches(){throw Error();}}]),'throw');
 assert.equal(collect([style('.target::before','before')]),'');
});
test('original ancestor context, all included nodes, original CSS and document-local sessions are used',()=>{
 const rule=style('.outside .target::-webkit-scrollbar','original var(--value)');
 const node={matches:s=>s==='.outside .target'};
 assert.equal(collect([rule],[node]),rule.cssText);
 assert.equal(collect([rule],[]),'');
 assert.equal(collect([rule],[node]),rule.cssText);
});
test('import recursion, active media, global dedup and inaccessible sheets retain upstream semantics',()=>{
 const target=style('.target::-webkit-scrollbar','literal'),sheet={cssRules:[target]};
 assert.equal(collect([{type:3,styleSheet:sheet},{type:4,conditionText:'all',cssRules:[target,style('.target::-webkit-scrollbar-thumb','thumb')]}]),'literalthumb');
 const view={matchMedia:query=>({matches:query==='all'})},media=(conditionText,css)=>({type:4,conditionText,cssRules:[style('.target::-webkit-scrollbar',css)]});
 const document={defaultView:view,styleSheets:[{cssRules:[media('all','active'),media('not all','inactive'),{type:3,media:{mediaText:'not all'},styleSheet:{cssRules:[style('.target::-webkit-scrollbar','import')]}}]},{disabled:true,cssRules:[style('.target::-webkit-scrollbar','disabled')]},{media:{mediaText:'not all'},cssRules:[style('.target::-webkit-scrollbar','sheet')]}]};
 assert.equal(collectScrollbarCss({ownerDocument:document},[{matches:()=>true}],()=>{}),'active');
 const blocked={get cssRules(){throw Error('cross-origin');}};
 assert.equal(collectScrollbarCss({ownerDocument:{styleSheets:[blocked,sheet]}},[{matches:()=>true}],()=>{}),'literal');
});
test('bounded traversal propagates cancellation and limit failures rather than dropping CSS',()=>{
 assert.throws(()=>collectScrollbarCss({ownerDocument:{styleSheets:[{cssRules:[style('.target::-webkit-scrollbar')]}]}},[],()=>{throw Object.assign(Error(),{code:'ABORTED'});}),{code:'ABORTED'});
 let nested=[style('.target::-webkit-scrollbar')];for(let i=0;i<66;i++)nested=[{type:4,conditionText:'all',cssRules:nested}];
 assert.throws(()=>collect(nested),{code:'OUTPUT_LIMIT'});
});
test('original meter/progress/slider pattern is preserved conservatively',()=>{
 for(const pseudo of ['::-webkit-meter-bar','::-webkit-progress-value','::-webkit-slider-thumb','::-moz-meter-bar','::-moz-progress-bar']){
  assert.equal(collect([style('.target'+pseudo,'kept')]),'kept',pseudo);
  assert.equal(collect([style('.else'+pseudo,'dropped')]),'',pseudo);
 }
 assert.equal(collect([style('.else::-webkit-scrollbar-unknown','unknown')]),'unknown');
});
test('oversized CSS rejects and cyclic import traversal terminates without a cache',()=>{
 assert.throws(()=>collect([style('.target::-webkit-scrollbar','x'.repeat(4_000_001))]),{code:'OUTPUT_LIMIT'});
 const sheet={cssRules:[]};sheet.cssRules.push({type:3,styleSheet:sheet},style('.target::-webkit-scrollbar','once'));
 assert.equal(collectScrollbarCss({ownerDocument:{styleSheets:[sheet]}},[{matches:()=>true}],()=>{}),'once');
});
test('actual Table scrollbar thumb hover hosts prove unrelatedness without changing original related CSS',()=>{
 const css='.comins-table__body-viewport::-webkit-scrollbar-thumb:hover,.comins-table__horizontal-scrollbar::-webkit-scrollbar-thumb:hover { background: var(--comins-table-accent-strong); }';
 const selector=css.slice(0,css.indexOf('{')).trim();
 assert.equal(collect([style(selector,css)]),'');
 assert.equal(collect([style(selector,css)],[{matches:host=>host==='.comins-table__horizontal-scrollbar'}]),css);
});

test('only bounded hover/active suffix tokens broaden host relevance; related state CSS remains unchanged',()=>{
 assert.deepEqual(scrollbarHosts('.target::-webkit-scrollbar-thumb:hover:active'),['.target']);
 for(const suffix of [':hovering',':active-state',':hover(.x)',':not(.x)',':hover > .x',':hover::before',':hover\\31'])assert.equal(scrollbarHosts('.else::-webkit-scrollbar-thumb'+suffix),undefined,suffix);
 const css='original var(--panel)';
 assert.equal(collect([style('.target::-webkit-scrollbar-thumb:hover',css)]),css);
 assert.equal(collect([style('.else::-webkit-scrollbar-thumb:hover,.target::-webkit-scrollbar-thumb:active',css)]),css);
 assert.equal(collect([style('.else::-webkit-scrollbar-thumb:hover,.unknown::-webkit-scrollbar-thumb:unknown',css)]),css);
});

test('a retained rule naming excluded content rejects, including escaped names',()=>{
 const run=(selector,names)=>collectScrollbarCss({ownerDocument:{styleSheets:[{cssRules:[style(selector)]}]}},[{matches:s=>s!=='.secret'&&!s.includes('hidden')}],()=>{},new Set(names));
 for(const [selector,name] of [[':is(.a,#secret)::-webkit-scrollbar','#secret'],['.secret~.a::-webkit-scrollbar','.secret'],[':is(.a,[id="x"])::-webkit-scrollbar','#x'],['[id="x"]+.a::-webkit-scrollbar','#x'],['.w\\:1:hover::-webkit-scrollbar','.w:1'],['#\\31 a:hover::-webkit-scrollbar','#1a']])assert.throws(()=>run(selector,[name]),{code:'UNSUPPORTED_CONTENT'},selector);
 assert.equal(run('.secret-two::-webkit-scrollbar',['.secret','#secret-two']),'.secret-two::-webkit-scrollbar{background:red}');
 for(const other of ['.secret','[id="hidden"]','#hidden'])assert.equal(run(`.a::-webkit-scrollbar, ${other}::-webkit-scrollbar`,['.secret','#hidden']),'.a::-webkit-scrollbar{background:red}');
});

test('source classes in the engine namespace are renamed only as class tokens',()=>{
 const run=selector=>collect([style(selector)],[{matches:()=>true}]);
 assert.equal(run('.c7 .s.c12::-webkit-scrollbar'),'.comins-source-c7 .s.comins-source-c12::-webkit-scrollbar{background:red}');
 for(const selector of ['.c7x::-webkit-scrollbar','.c7-a::-webkit-scrollbar','[data-x=".c7"]::-webkit-scrollbar','.a\\.c7::-webkit-scrollbar'])assert.equal(run(selector),selector+'{background:red}');
});

test('nested rules and class attribute selectors that could escape checks reject',()=>{
 const nested={type:1,selectorText:'.a::-webkit-scrollbar',cssText:'.a::-webkit-scrollbar { width: 8px; & #secret { color: red; } }',style:{},cssRules:[{type:1}]};
 const doc=rules=>({ownerDocument:{styleSheets:[{cssRules:rules}]}});
 assert.throws(()=>collectScrollbarCss(doc([nested]),[{matches:()=>true,classList:[]}],()=>{},new Set(['#secret'])),{code:'UNSUPPORTED_CONTENT'});
 assert.equal(collectScrollbarCss(doc([nested]),[{matches:()=>true,classList:[]}],()=>{}),nested.cssText);
 const engine={...nested,cssText:'.a::-webkit-scrollbar { width: 8px; .c1 & { color: red; } }'};
 assert.throws(()=>collectScrollbarCss(doc([engine]),[{matches:()=>true,classList:[]}],()=>{}),{code:'UNSUPPORTED_CONTENT'});
});

test('a rule rejects only when the rename changes what its class attribute selectors match',()=>{
 // [class~="name"] and [class*="part"] are enough for this fake element.
 const element=value=>({get classList(){const list=value.split(/\s+/).filter(Boolean);list.replace=(a,b)=>{value=list.map(n=>n===a?b:n).join(' ');};return list;},
  getAttribute:()=>value,setAttribute(_,next){value=next;},
  matches(selector){const name=/^\.((?:\\63 |[\w-])+)$/.exec(selector);if(name)return value.split(/\s+/).includes(name[1].replace('\\63 ','c'));const [,op,wanted]=/class([~*])="([^"]*)"/.exec(selector)??[];return op==='~'?value.split(/\s+/).includes(wanted):op==='*'?value.includes(wanted):true;}});
 const run=(selector,classes)=>collectScrollbarCss({ownerDocument:{createElement:()=>element(''),styleSheets:[{cssRules:[style(selector)]}]}},[{matches:()=>true,classList:[]}],()=>{},undefined,undefined,classes.map(element));
 for(const [selector,name] of [['[class~="c77"]','c77'],['[*|class~="c77"]','c77'],['[|class~="c77"]','c77'],['.ok, [class*="source"]','c7'],['[class~="c77"] + .box','c77'],['.ok, .comins-source-c7','c7'],['.ok, .comins-source-\\63 7','c7'],[':not(.comins-source-c7)','c7']])
  assert.throws(()=>run(selector+'::-webkit-scrollbar',[name]),{code:'UNSUPPORTED_CONTENT'},selector);
 const variable='.ok::-webkit-scrollbar{background:var(--comins-source-bg,red)}';
 assert.equal(collectScrollbarCss({ownerDocument:{createElement:()=>element(''),styleSheets:[{cssRules:[style('.ok::-webkit-scrollbar',variable)]}]}},[{matches:()=>true,classList:[]}],()=>{},undefined,undefined,[element('c77')]),variable);
 for(const [selector,name] of [['[class~="other"]','c77'],['[class~="c77"]','x77'],['[class~="other"] + .box','c77'],['[title="[class]"]','c77'],['[data-class~="c77"]','c77'],['.comins-source-c5','x7'],['.ok, .comins-source-c5','c7'],[':not(.comins-source-c5)','c7']])
  assert.equal(run(selector+'::-webkit-scrollbar',[name]),selector+'::-webkit-scrollbar{background:red}');
});

test('the rename prefix avoids every source class that starts with it',async()=>{
 const {classPrefix}=await import('../../dist/engine/scrollbar-css.js');
 assert.equal(classPrefix(['a','c77']),'comins-source-');
 assert.equal(classPrefix(['c77','comins-source-c77']),'comins-source2-');
 assert.equal(classPrefix(['comins-source-x','comins-source2-y']),'comins-source3-');
 assert.equal(classPrefix(['comins-source-x','comins-source3-y']),'comins-source2-');
});
