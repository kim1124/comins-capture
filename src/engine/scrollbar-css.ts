import {CaptureError} from '../errors.js';

// SnapDOM 3.2.0 yo/Hf의 수집 범위는 유지하며, 확실히 무관한 host만 제외한다.
const enginePattern=/::-(?:webkit-(?:scrollbar|meter|progress|slider)|moz-(?:meter|progress))/i;
const terminalPseudo=/::-(?:webkit-(?:scrollbar(?:-button|-thumb|-track|-track-piece|-corner)?|resizer|meter(?:-bar|-inner-element|-optimum-value|-suboptimum-value|-even-less-good-value)?|progress(?:-bar|-value|-inner-element)?|slider(?:-thumb|-runnable-track)?)|moz-(?:meter-bar|progress-bar))(?::(?:hover|active|horizontal|vertical|decrement|increment|start|end|double-button|single-button|no-button|corner-present|window-inactive))*$/i;

/** Deliberately incomplete selector analysis: unknown always retains the original rule. */
export function scrollbarHosts(selector:string):readonly string[]|undefined {
  return scrollbarParts(selector)?.map(part=>part.host);
}
const SELECTOR_LIMIT=16_384;
/** Top-level parts of a selector list, or undefined when it cannot be read. */
function selectorList(selector:string,limit=SELECTOR_LIMIT):readonly string[]|undefined {
  if(selector.length>limit)return;
  const parts:string[]=[];let start=0,quote='',comment=false,escaped=false;
  const stack:string[]=[];
  for(let i=0;i<selector.length;i++){
    const c=selector[i]!,next=selector[i+1];
    if(comment){if(c==='*'&&next==='/'){comment=false;i++;}continue;}
    if(escaped){escaped=false;continue;}
    if(c==='\\'){escaped=true;continue;}
    if(quote){if(c===quote)quote='';continue;}
    if(c==='"'||c==="'"){quote=c;continue;}
    if(c==='/'&&next==='*'){comment=true;i++;continue;}
    if(c==='('||c==='[')stack.push(c);
    if(c===')'||c===']'){if(stack.pop()!==(c===')'?'(':'['))return;}
    if(c===','&&!stack.length){parts.push(selector.slice(start,i));start=i+1;}
  }
  if(quote||comment||escaped||stack.length)return;
  parts.push(selector.slice(start));
  return parts;
}
function scrollbarParts(selector:string):readonly {host:string;text:string}[]|undefined {
  const parts=selectorList(selector,Infinity);if(!parts)return;
  const hosts:{host:string;text:string}[]=[];
  for(const part of parts){
    const value=part.trim(),match=terminalPseudo.exec(value);
    if(!match)return;
    const host=value.slice(0,match.index);
    // hover/active are stripped only after a known native pseudo-element. The
    // host is a superset across those states: a matching host keeps the entire
    // original rule even when not currently hovered. Other pseudo syntax stays
    // unknown; matches() must never evaluate pseudo-element state on the host.
    // An escaped character is part of a name, not selector syntax.
    const plain=host.replace(/\\(?:[\da-f]{1,6}\s?|[^\n\r\f\da-f])/gi,'x');
    if(/[():\\]|\/\*/.test(plain))return;
    hosts.push({host:host.trim()?(/[\s>+~]$/.test(plain)?host+'*':host):'*',text:value});
  }
  return hosts;
}

const decode=(code:number)=>code&&code<=0x10ffff&&(code<0xd800||code>0xdfff)?String.fromCodePoint(code):'\ufffd';
/** Source classes shaped like generated ones are renamed in the clone and in kept rules. */
export const engineClass=/^c\d+$/;
export const renamedClass=(name:string,prefix='comins-source-')=>prefix+name;
/** A rename prefix that no source class starts with, so renamed classes never merge with one. */
export function classPrefix(classes:Iterable<string>):string {
  const used=new Set<string>();
  for(const name of classes){const match=/^comins-source\d*-/.exec(name);if(match)used.add(match[0]);}
  let prefix='comins-source-';
  for(let n=2;used.has(prefix);n++)prefix=`comins-source${n}-`;
  return prefix;
}
/** Attribute selectors for the class attribute, without strings that only look like one. */
const classAttributes=(selector:string)=>(selector.match(/\\.|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\[(?:[^\]"'\\]|\\.|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')*\]/g)??[])
  .filter(token=>/^\[\s*(?:[^\s|=\]]*\|)?\s*class(?![\w\\-]|[^\0-\x7f])/i.test(token));
const ident=String.raw`(?:\\(?:[\da-f]{1,6}[ \t\n\r\f]?|[^])|[\w-]|[^\0-\x7f])+`;
const classNames=new RegExp(`\\.${ident}`,'gi');
const compoundTokens=new RegExp(String.raw`\.${ident}|\\(?:[\da-f]{1,6}[ \t\n\r\f]?|[^])|\[(?:[^\]"'\\]|\\[^]|"(?:[^"\\]|\\[^])*"|'(?:[^'\\]|\\[^])*')*\]|[ \t\n\r\f>+~]+|[^]`,'gi');
/**
 * Each compound selector whose match can depend on the rename, and what is left of it: only its
 * type, id and other class parts, so an element that does not match `rest` cannot match the
 * compound before or after the rename.
 */
function renameCompounds(selector:string,prefix:string):readonly {tests:string[];rest:string}[] {
  const created=(token:string)=>namesIn(token)[0]?.startsWith('.'+prefix)??false;
  const parts=scrollbarParts(selector);
  if(!parts)return [{tests:[...classAttributes(selector),...(selector.match(classNames)??[]).filter(created)],rest:'*'}];
  return parts.flatMap(({host})=>{
    const compounds=[{tests:[] as string[],rest:''}];
    for(const token of host.match(compoundTokens)??[]){
      const current=compounds[compounds.length-1]!;
      if(/^[ \t\n\r\f>+~]/.test(token))compounds.push({tests:[],rest:''});
      else if(token[0]==='[')current.tests.push(...classAttributes(token));
      else if(token[0]==='.'&&created(token))current.tests.push(token);
      else current.rest+=token;
    }
    return compounds.filter(compound=>compound.tests.length).map(({tests,rest})=>({tests,rest:rest||'*'}));
  });
}
/** Renames the engine-namespace classes of a cloned element. */
export function renameEngineClasses(element:Element,prefix:string):void {
  for(const name of Array.from(element.classList))if(engineClass.test(name))element.classList.replace(name,renamedClass(name,prefix));
}
const renameClasses=(selector:string,prefix:string)=>selector.replace(/\\.|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\.(c\d+)(?![\w\\-]|[^\0-\x7f])/g,(token,name)=>name?'.'+renamedClass(name,prefix):token);
/** Holds the source class value, because the engine adds its own class to the clone. */
export const classAttribute='data-comins-class';
const attributeTokens=/\\(?:[\da-fA-F]{1,6}[ \t\n\r\f]?|[^])|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\[(?:[^\]"'\\]|\\.|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')*\]/g;
/** Points class attribute selectors at the copied source value. */
const sourceClassAttributes=(selector:string)=>selector.replace(attributeTokens,token=>token[0]==='['&&classAttributes(token).length?token.replace(/^(\[\s*(?:[^\s|=\]]*\|)?\s*)class/i,`$1${classAttribute}`):token);
const nestingTokens=new RegExp(`${attributeTokens.source}|&(${ident})?`,'gi');
/** Trims a selector but keeps the space that ends a hexadecimal escape, as in `#\\31 `. */
const trimmed=(part:string)=>{const text=part.trim();return /\s$/.test(part)&&/^(?:[^\\]|\\[^])*?\\[\da-f]{1,6}$/i.test(text)?text+' ':text;};
/**
 * The selector of a nested rule without nesting. An empty string matches nothing, and
 * undefined means that it cannot be written safely.
 */
function unnest(parent:string,selector:string):string|undefined {
  const parts=selectorList(selector);
  // The nesting selector cannot represent a pseudo-element.
  const owners=selectorList(parent)?.map(trimmed).filter(part=>!/::|:(?:before|after|first-line|first-letter)(?![\w-])/i.test(part.replace(attributeTokens,'')));
  if(!parts||!owners)return;
  if(!owners.length)return '';
  const any=`:is(${owners.join(',')})`,result:string[]=[];let length=0;
  for(const item of parts){
    let part=trimmed(item),count=0;
    const nesting=(text:string)=>{let found=0;for(const match of text.matchAll(nestingTokens))if(match[0][0]==='&')found++;return found;};
    count=nesting(part);
    if(!count||/^[>+~]/.test(part)){part='& '+part;count++;}
    if((length+=part.length+count*any.length)>SELECTOR_LIMIT)return;
    // One parent in front needs no :is(), so the host can still be matched to captured nodes.
    const plain=owners.length===1&&count===1&&/^&(?![\w\\-]|[^\0-\x7f])/.test(part);
    result.push(plain?owners[0]+part.slice(1):part.replace(nestingTokens,(token,type)=>token[0]==='&'?(type??'')+any:token));
  }
  return result.join(',');
}
/** The element part of one selector and its native scrollbar part, for matching only. */
function hostOf(part:string):{host:string;pseudo:string}|undefined {
  const value=part.trim(),match=terminalPseudo.exec(value);if(!match)return;
  const host=value.slice(0,match.index),bare=host.replace(attributeTokens,'x');
  if(bare.includes('::'))return;
  return {host:host.trim()?(/[\s>+~]$/.test(bare)?host+'*':host):'*',pseudo:match[0]};
}
/** Marks the cloned elements that a selector matched in the source. */
const scrollbarAttribute='data-comins-scrollbar';
const unescaped=(text:string)=>text.replace(/\\(?:([\da-f]{1,6})[ \t\n\r\f]?|([^\n\r\f]))/gi,(_,hex,char)=>hex?decode(parseInt(hex,16)):char);
/** Names that id and class attribute selectors compare with, written like namesIn(). */
function attributeNames(selector:string):string[] {
  return (selector.match(attributeTokens)??[]).flatMap(token=>{
    const [,name,value]=/^\[\s*(?:[^\s|=\]]*\|)?\s*((?:\\(?:[\da-f]{1,6}[ \t\n\r\f]?|[^])|[\w-])+)\s*[~|^$*]?=\s*("(?:[^"\\]|\\[^])*"|'(?:[^'\\]|\\[^])*'|(?:\\(?:[\da-f]{1,6}[ \t\n\r\f]?|[^])|[^ \t\n\r\f\]])+)/i.exec(token)??[];
    const sign={id:'#',class:'.'}[unescaped(name??'').toLowerCase()];
    if(!sign)return [];
    // An id is one name even with spaces. Only ASCII spaces separate class names.
    const text=unescaped(value!.replace(/^(["'])([^]*)\1$/,'$2'));
    return (sign==='#'?[text]:text.split(/[ \t\n\r\f]+/)).filter(Boolean).map(word=>sign+word);
  });
}
/** Unescaped id and class names written in a selector, including inside functions. */
function namesIn(selector:string):string[] {
  return Array.from(selector.matchAll(/[#.]((?:\\(?:[\da-f]{1,6}[ \t\n\r\f]?|[^\n\r\f\da-f])|[\w-]|[^\0-\x7f])+)/gi),
    match=>match[0][0]+unescaped(match[1]!));
}

/** Call-owned traversal; no document cache or retained DOM references. */
export function collectScrollbarCss(root:Element,nodes:readonly Element[],checkpoint:()=>void,privateNames?:ReadonlySet<string>,prefix='comins-source-',cloned:readonly Element[]=nodes,copies?:ReadonlyMap<Element,Element>):string {
  let work=0,bytes=0;
  const view=root.ownerDocument.defaultView;
  // The SVG validator rejects at-rules. Keep what applies now, like every other
  // computed value in the snapshot, instead of emitting the condition.
  const applies=(query:string|undefined)=>!query||!view||view.matchMedia(query).matches;
  const supported=(condition:string)=>{const css=(view as (Window & typeof globalThis)|null)?.CSS;try{return !css?.supports||css.supports(condition);}catch{return false;}};
  const seen=new Set<string>(),active=new Set<CSSStyleSheet>();
  const tick=()=>{checkpoint();if(++work>250_000)throw new CaptureError('OUTPUT_LIMIT','capture');};
  const captured=new Set(nodes);
  const matched=(host:string)=>{
    tick();
    // One native search per selector, so long lists on large pages stay within the work limit.
    if(root.querySelectorAll){
      let found:Element[];
      try{found=[...(root.matches(host)?[root]:[]),...Array.from(root.querySelectorAll(host))];}catch{return true;}
      return found.some(element=>captured.has(element));
    }
    for(const node of nodes){tick();try{if(node.matches(host))return true;}catch{return true;}}
    return false;
  };
  let probes:(readonly [Element,Element,readonly Element[]])[]|undefined;
  // One pair of detached elements, before and after the rename, per distinct class value,
  // with the source elements that have it.
  const renames=()=>{
    if(probes)return probes;
    const values=new Map<string,Element[]>();
    for(const node of cloned){tick();if(Array.from(node.classList).some(name=>engineClass.test(name))){const value=node.getAttribute('class')!,same=values.get(value);if(same)same.push(node);else values.set(value,[node]);}}
    return probes=Array.from(values,([value,elements])=>{
      const probe=()=>{const element=root.ownerDocument.createElement('i');element.setAttribute('class',value);return element;};
      const before=probe(),after=probe();
      renameEngineClasses(after,prefix);return [before,after,elements] as const;
    });
  };
  const matches=(element:Element,selector:string)=>{tick();try{return element.matches(selector);}catch{return;}};
  // True when the rename changes whether an element matches a class selector in this rule.
  // Elements that fail the rest of the same compound do not count; an unknown result does.
  const dependsOnRename=(text:string)=>renameCompounds(text,prefix).some(({tests,rest})=>tests.some(token=>renames().some(([before,after,elements])=>{
    const was=matches(before,token);
    return (was===undefined||was!==matches(after,token))&&elements.some(element=>matches(element,rest)!==false);
  })));
  // Without a doctype class and id selectors ignore ASCII case, but the SVG output does not.
  const quirks=root.ownerDocument.compatMode==='BackCompat';
  const folded=(name:string)=>quirks?name.replace(/[A-Z]+/g,part=>part.toLowerCase()):name;
  let hidden:Set<string>|undefined;
  /** The selector to keep, or undefined when no captured node can match. */
  const kept=(selector:string):string|undefined=>{
    const parts=scrollbarParts(selector);
    if(!privateNames)return !parts||parts.some(part=>matched(part.host))?selector:undefined;
    // Without states, a selector with structural or logical pseudo-classes either matches now or never.
    if(!parts){
      const list=selectorList(selector,Infinity)?.map(part=>({text:part.trim(),host:hostOf(part)?.host}));
      if(list?.every(({host})=>host&&!/:(?!(?:is|where|not|has|nth-[a-z-]+|lang|dir)\(|(?:(?:first|last|only)-(?:child|of-type)|root|empty)(?![\w-]))/i.test(host.replace(attributeTokens,'x')))){
        const related=list.filter(({host})=>matched(host!)).map(({text})=>text).join(',');
        if(!related)return;
        selector=related;
      }
    }
    // With exclusions keep only the parts that captured nodes match. What remains must
    // not describe an excluded element by name, attribute or sibling position.
    const text=parts?parts.filter(part=>matched(part.host)).map(part=>part.text).join(','):selector;
    if(!text)return;
    hidden??=new Set(Array.from(privateNames,folded));
    if([...namesIn(text),...attributeNames(text)].some(name=>hidden!.has(folded(name)))||text.includes('[')&&(!parts||/[+~](?!=)/.test(text)))throw new CaptureError('UNSUPPORTED_CONTENT','capture');
    return text;
  };
  const rulesOf=(sheet:CSSStyleSheet):CSSRuleList|undefined=>{try{return sheet.cssRules;}catch{return;}};
  // An identical later rule wins the cascade again, so it keeps its last position.
  const emit=(css:string)=>{if(!seen.delete(css)){bytes+=css.length;if(bytes>4_000_000)throw new CaptureError('OUTPUT_LIMIT','capture');}seen.add(css);};
  const marked=new Map<string,string>(),names=new Map<string,string>();
  /**
   * Ancestors, siblings, attributes and states of the source can be missing in the output. A
   * selector that reads them names the elements it matches now and keeps its specificity.
   */
  const located=(text:string,output:string)=>{
    const before=selectorList(text,Infinity),after=selectorList(output,Infinity);
    if(!copies||!before||before.length!==after?.length)return output;
    return after.map((part,index)=>{
      const known=marked.get(part);if(known!==undefined)return known;
      const source=hostOf(before[index]!),target=hostOf(part);let result=part;
      // The SVG validator rejects escapes, and an escaped name needs none where only its specificity counts.
      if(source&&target&&(quirks||/[\\\s>+~:[]/.test(target.host)))try{
        checkpoint();
        let name=names.get(source.host);const wanted=name===undefined?[...(root.matches(source.host)?[root]:[]),...Array.from(root.querySelectorAll(source.host))].flatMap(element=>copies.get(element)??[]):[];
        if(name===undefined)names.set(source.host,name=wanted.length?`s${names.size}`:'');
        // The size limit bounds these marks; broad rules would use up the selector work limit.
        for(const element of wanted){checkpoint();bytes+=name.length+1;if(bytes>4_000_000)throw new CaptureError('OUTPUT_LIMIT','capture');element.setAttribute(scrollbarAttribute,`${element.getAttribute(scrollbarAttribute)??''} ${name}`.trim());}
        result=name?`:is(:where([${scrollbarAttribute}~="${name}"]),${target.host.replace(/\\(?:[\da-f]{1,6}[ \t\n\r\f]?|[^])/gi,'x')}:not(*))${target.pseudo}`:'';
      }catch(error){if(error instanceof CaptureError)throw error;}
      marked.set(part,result);return result;
    }).filter(Boolean).join(',');
  };
  /** `nested` replaces the original rule text when the rule is nested or has nested rules. */
  const keep=(selector:string,source:string,nested?:string)=>{
    // Outside @scope, :scope and a top-level & are the document root, but matches() and querySelectorAll() read them
    // as their element. Only & adds no specificity.
    const text=kept(selector.replace(/"[^"\\]*(?:\\[^][^"\\]*)*"|'[^'\\]*(?:\\[^][^'\\]*)*'|\\[^]|:scope(?![\w-])/gi,token=>token[0]===':'?':root':token).replace(nestingTokens,(token,type)=>token[0]==='&'?(type??'')+':where(:root)':token));if(text===undefined)return;
    // The rename must not change which elements a kept rule matches, and internal
    // attributes exist only in the clone.
    if(dependsOnRename(text)||/data-comins-/i.test(text))throw new CaptureError('UNSUPPORTED_CONTENT','capture');
    const output=located(text,sourceClassAttributes(renameClasses(text,prefix)));
    if(!output)return;
    if(nested!==undefined){if(nested)emit(`${output} { ${nested} }`);return;}
    if(output!==selector&&!source.startsWith(selector))throw new CaptureError('UNSUPPORTED_CONTENT','capture');
    const css=output===selector?source:output+source.slice(selector.length);if(css)emit(css);
  };
  /** `parent` is the unnested selector around these rules; false when it could not be written. */
  const visit=(rules:CSSRuleList,depth:number,parent?:string|false):void=>{
    if(depth>64)throw new CaptureError('OUTPUT_LIMIT','capture');
    for(let index=0;index<rules.length;index++){
      tick();const rule=rules[index]!;
      if(rule.type===3){
        const sheet=(rule as CSSImportRule).styleSheet;
        // A layer is lost in the output: the rules apply in their place, by specificity.
        if(sheet&&!sheet.disabled&&applies((rule as CSSImportRule).media?.mediaText)&&!active.has(sheet)){const nested=rulesOf(sheet);if(nested){active.add(sheet);try{visit(nested,depth+1);}finally{active.delete(sheet);}}}
      }else if(rule.type===4){
        const media=rule as CSSMediaRule;
        if(applies(media.conditionText))visit(media.cssRules,depth+1,parent);
      }else if(rule.type===12){
        const supports=rule as CSSSupportsRule;
        if(supported(supports.conditionText))visit(supports.cssRules,depth+1,parent);
      }else if(rule.type===1){
        const style=rule as CSSStyleRule,own=style.selectorText||'',children=style.cssRules?.length?style.cssRules:undefined;
        const selector=parent===undefined?own:parent===false?undefined:parent&&unnest(parent,own);
        if(selector===undefined){if(enginePattern.test(own))throw new CaptureError('UNSUPPORTED_CONTENT','capture');}
        else if(enginePattern.test(selector))keep(selector,style.cssText,children||parent!==undefined?style.style.cssText:undefined);
        if(children)visit(children,depth+1,selector??false);
      }else if(rule.type===0&&parent&&'style' in rule&&!('cssRules' in rule)&&enginePattern.test(parent)){
        // Declarations written after a nested rule belong to the rule around them.
        keep(parent,'',(rule as unknown as CSSStyleRule).style.cssText);
      }
    }
  };
  for(const sheet of Array.from(root.ownerDocument.styleSheets)){
    tick();if(sheet.disabled||!applies(sheet.media?.mediaText))continue;
    const rules=rulesOf(sheet);if(rules){active.add(sheet);try{visit(rules,0);}finally{active.delete(sheet);}}
  }
  return Array.from(seen).join('');
}
