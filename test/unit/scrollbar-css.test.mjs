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

test('attribute selectors compare whole ids and ASCII-separated class names with excluded names',()=>{
 const run=(selector,name)=>collectScrollbarCss({ownerDocument:{styleSheets:[{cssRules:[style(selector+'::-webkit-scrollbar')]}]}},[{matches:()=>true,classList:[]}],()=>{},new Set([name]));
 for(const [selector,name] of [['[id="a b" i]','#a b'],['[id="a\u00a0b" i]','#a\u00a0b'],['[class~="a\u00a0b" i]','.a\u00a0b'],['[class~="\\61\u00a0b" i]','.a\u00a0b'],['[class="x secret"]','.secret'],['[id="s\\65 cret"]','#secret'],['[class~=a\u00a0b i]','.a\u00a0b'],['[id=a\u00a0b i]','#a\u00a0b'],[':is(.ok,.\\61\u00a0b)','.a\u00a0b']])
  assert.throws(()=>run(selector,name),{code:'UNSUPPORTED_CONTENT'},selector);
 for(const [selector,name] of [['[id="a b"]','#a'],['[class~="a\u00a0b"]','.a']])assert.match(run(selector,name),/width|background/,selector);
});
test('a native search counts only captured nodes and does not hide limit or cancellation errors',()=>{
 const node={},unseen={},list=(count,extra=[])=>({cssRules:[...Array.from({length:count},(_,i)=>style(`.u${i}::-webkit-scrollbar`)),...extra]});
 const root=(found,sheet)=>({ownerDocument:{styleSheets:[sheet]},matches:()=>false,querySelectorAll:host=>host==='.kept'?[unseen,node]:found});
 assert.equal(collectScrollbarCss(root([unseen],list(600,[style('.kept::-webkit-scrollbar','kept')])),Array(600).fill(node),()=>{}),'kept');
 // One step for the sheet and two per rule: the search of the last rule is the first step past 250,000.
 assert.equal(collectScrollbarCss(root([],list(124_999)),[node],()=>{}),'');
 assert.throws(()=>collectScrollbarCss(root([],list(125_000)),[node],()=>{}),{code:'OUTPUT_LIMIT'});
 for(let allowed=1;allowed<4;allowed++){let calls=0;assert.throws(()=>collectScrollbarCss(root([],list(1)),[node],()=>{if(++calls>=allowed)throw Object.assign(Error(),{code:'ABORTED'});}),{code:'ABORTED'},`call ${allowed}`);if(calls<allowed)break;}
});

test('source classes in the engine namespace are renamed only as class tokens',()=>{
 const run=selector=>collect([style(selector)],[{matches:()=>true}]);
 assert.equal(run('.c7 .s.c12::-webkit-scrollbar'),'.comins-source-c7 .s.comins-source-c12::-webkit-scrollbar{background:red}');
 for(const selector of ['.c7x::-webkit-scrollbar','.c7-a::-webkit-scrollbar','[data-x=".c7"]::-webkit-scrollbar','.a\\.c7::-webkit-scrollbar'])assert.equal(run(selector),selector+'{background:red}');
});

const rule=(selectorText,declarations,cssRules=[])=>({type:1,selectorText,cssText:`${selectorText} { ${declarations} }`,style:{cssText:declarations},cssRules});
const any=[{matches:()=>true,classList:[]}],run=(rules,privateNames,view)=>collectScrollbarCss({ownerDocument:{defaultView:view,styleSheets:[{cssRules:rules}]}},any,()=>{},privateNames&&new Set(privateNames));
test('nested rules are written out with the selector they stand for',()=>{
 const bar='::-webkit-scrollbar',inner=selector=>rule(selector+bar,'width: 1px;');
 for(const [parent,child,expected] of [['.a','& .b',`.a .b${bar}`],['.a','.b',`.a .b${bar}`],['.a','> .b',`.a > .b${bar}`],['.a','&',`.a${bar}`],['.a','&.b',`.a.b${bar}`],
  ['.a','.x &',`.x :is(.a)${bar}`],['.a','&div',`div:is(.a)${bar}`],['.a','& + &',`:is(.a) + :is(.a)${bar}`],['.a, .b','& .c',`:is(.a,.b) .c${bar}`],['.a','[title="&"]',`.a [title="&"]${bar}`],['.a\\&b','&',`.a\\&b${bar}`]])
  assert.equal(run([rule(parent,'',[inner(child)])]),`${expected} { width: 1px; }`,`${parent} { ${child} }`);
 assert.equal(run([rule('.a','',[rule('&.b','',[inner('& .c')])])]),`.a.b .c${bar} { width: 1px; }`);
 assert.equal(run([rule('.a, .b','',[rule(`.c${bar}, .d${bar}`,'width: 1px;')])]),`:is(.a,.b) .c${bar},:is(.a,.b) .d${bar} { width: 1px; }`);
});
test('declarations around nested rules stay in order and pseudo-element parents match nothing',()=>{
 const later={type:0,style:{cssText:'width: 3px;'}},parent={...rule('.a::-webkit-scrollbar','width: 1px;',[rule('&.x','width: 2px;'),later]),cssText:'unused { nested }'};
 assert.equal(run([parent]),'.a::-webkit-scrollbar { width: 1px; }.a::-webkit-scrollbar { width: 3px; }');
 assert.equal(run([{type:4,conditionText:'all',cssRules:[later]}]),'');
 // Nested rules keep the checks for private and generated names.
 assert.throws(()=>run([rule('.a','',[rule('& #secret::-webkit-scrollbar','width: 1px;')])],['#secret']),{code:'UNSUPPORTED_CONTENT'});
 assert.throws(()=>run([rule('.secret','',[rule('&::-webkit-scrollbar','width: 1px;')])],['.secret']),{code:'UNSUPPORTED_CONTENT'});
 assert.throws(()=>run([rule('[data-comins-node]::-webkit-scrollbar','width: 1px;')]),{code:'UNSUPPORTED_CONTENT'});
});
test('a nested selector that grows too long rejects only when it styles a scrollbar',()=>{
 const grow=leaf=>{let rules=[leaf];for(let i=0;i<12;i++)rules=[rule('& &, & &','',rules)];return [rule('.a','',rules)];};
 assert.equal(run(grow(rule('& .b','color: red;'))),'');
 assert.throws(()=>run(grow(rule('&::-webkit-scrollbar','width: 1px;'))),{code:'UNSUPPORTED_CONTENT'});
});
test('@supports rules apply only when the condition holds',()=>{
 const view={matchMedia:()=>({matches:true}),CSS:{supports:text=>{if(text==='broken')throw Error();return text==='(display: grid)';}}},supports=conditionText=>({type:12,conditionText,cssRules:[style('.a::-webkit-scrollbar',conditionText)]});
 assert.equal(run([supports('(display: grid)'),supports('(display: none-such)'),supports('broken')],undefined,view),'(display: grid)');
});
test('a repeated rule keeps its last position',()=>{
 const wide=style('.target::-webkit-scrollbar','wide '),narrow=style('.target::-webkit-scrollbar','narrow ');
 assert.equal(collect([wide,narrow,wide]),'narrow wide ');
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
  assert.equal(run(selector+'::-webkit-scrollbar',[name]),selector.replace(/^\[class/,'[data-comins-class')+'::-webkit-scrollbar{background:red}');
});

test('the rename prefix avoids every source class that starts with it',async()=>{
 const {classPrefix}=await import('../../dist/engine/scrollbar-css.js');
 assert.equal(classPrefix(['a','c77']),'comins-source-');
 assert.equal(classPrefix(['c77','comins-source-c77']),'comins-source2-');
 assert.equal(classPrefix(['comins-source-x','comins-source2-y']),'comins-source3-');
 assert.equal(classPrefix(['comins-source-x','comins-source3-y']),'comins-source2-');
});
