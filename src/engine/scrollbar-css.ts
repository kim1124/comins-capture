import {CaptureError} from '../errors.js';

// SnapDOM 3.2.0 yo/Hf의 수집 범위는 유지하며, 확실히 무관한 host만 제외한다.
const enginePattern=/::-(?:webkit-(?:scrollbar|meter|progress|slider)|moz-(?:meter|progress))/i;
const terminalPseudo=/::-(?:webkit-(?:scrollbar(?:-button|-thumb|-track|-track-piece|-corner)?|resizer|meter(?:-bar|-inner-element|-optimum-value|-suboptimum-value|-even-less-good-value)?|progress(?:-bar|-value|-inner-element)?|slider(?:-thumb|-runnable-track)?)|moz-(?:meter-bar|progress-bar))(?::(?:hover|active))*$/i;

/** Deliberately incomplete selector analysis: unknown always retains the original rule. */
export function scrollbarHosts(selector:string):readonly string[]|undefined {
  return scrollbarParts(selector)?.map(part=>part.host);
}
function scrollbarParts(selector:string):readonly {host:string;text:string}[]|undefined {
  if(selector.length>16_384)return;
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
/** Unescaped id and class names written in a selector, including inside functions. */
function namesIn(selector:string):string[] {
  return Array.from(selector.matchAll(/[#.]((?:\\(?:[\da-f]{1,6}\s?|[^\n\r\f\da-f])|[\w-]|[^\0-\x7f])+)/gi),
    match=>match[0][0]+match[1]!.replace(/\\(?:([\da-f]{1,6})\s?|([^\n\r\f]))/gi,(_,hex,char)=>hex?decode(parseInt(hex,16)):char));
}

/** Call-owned traversal; no document cache or retained DOM references. */
export function collectScrollbarCss(root:Element,nodes:readonly Element[],checkpoint:()=>void,privateNames?:ReadonlySet<string>,prefix='comins-source-',cloned:readonly Element[]=nodes):string {
  let work=0,bytes=0;
  const view=root.ownerDocument.defaultView;
  // The SVG validator rejects at-rules. Keep what applies now, like every other
  // computed value in the snapshot, instead of emitting the condition.
  const applies=(query:string|undefined)=>!query||!view||view.matchMedia(query).matches;
  const seen=new Set<string>(),active=new Set<CSSStyleSheet>();
  const tick=()=>{checkpoint();if(++work>250_000)throw new CaptureError('OUTPUT_LIMIT','capture');};
  const matched=(host:string)=>{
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
  /** The selector to keep, or undefined when no captured node can match. */
  const kept=(selector:string):string|undefined=>{
    const parts=scrollbarParts(selector);
    if(!privateNames)return !parts||parts.some(part=>matched(part.host))?selector:undefined;
    // With exclusions keep only the parts that captured nodes match. What remains must
    // not describe an excluded element by name, attribute or sibling position.
    const text=parts?parts.filter(part=>matched(part.host)).map(part=>part.text).join(','):selector;
    if(!text)return;
    if(namesIn(text).some(name=>privateNames.has(name))||text.includes('[')&&(!parts||/[+~](?!=)/.test(text)))throw new CaptureError('UNSUPPORTED_CONTENT','capture');
    return text;
  };
  const rulesOf=(sheet:CSSStyleSheet):CSSRuleList|undefined=>{try{return sheet.cssRules;}catch{return;}};
  const visit=(rules:CSSRuleList,depth:number):string=>{
    if(depth>64)throw new CaptureError('OUTPUT_LIMIT','capture');
    let result='';
    for(let index=0;index<rules.length;index++){
      tick();const rule=rules[index]!;
      if(rule.type===3){
        const sheet=(rule as CSSImportRule).styleSheet;
        if(sheet&&!sheet.disabled&&applies((rule as CSSImportRule).media?.mediaText)&&!active.has(sheet)){const nested=rulesOf(sheet);if(nested){active.add(sheet);try{result+=visit(nested,depth+1);}finally{active.delete(sheet);}}}
      }else if(rule.type===4){
        const media=rule as CSSMediaRule;
        if(applies(media.conditionText))result+=visit(media.cssRules,depth+1);
      }else if(rule.type===1){
        const style=rule as CSSStyleRule,selector=style.selectorText||'';
        const text=enginePattern.test(selector)?kept(selector):undefined;
        if(text!==undefined){
          // Nested rules are serialized with the parent but escape the checks above.
          if(privateNames&&style.cssRules?.length)throw new CaptureError('UNSUPPORTED_CONTENT','capture');
          const output=renameClasses(text,prefix),source=style.cssText;
          // The rename must not change which elements a kept rule matches. Nested rules are
          // copied as they are, so they may not mention an engine-namespace class at all.
          if(dependsOnRename(text)||
            style.cssRules?.length&&/\.c(?:\d|omins-source)|\[[^\]]*class/i.test(source.slice(selector.length)))throw new CaptureError('UNSUPPORTED_CONTENT','capture');
          if(output!==selector&&!source.startsWith(selector))throw new CaptureError('UNSUPPORTED_CONTENT','capture');
          const css=output===selector?source:output+source.slice(selector.length);if(css&&!seen.has(css)){seen.add(css);bytes+=css.length;if(bytes>4_000_000)throw new CaptureError('OUTPUT_LIMIT','capture');result+=css;}
        }
      }
    }
    return result;
  };
  let css='';
  for(const sheet of Array.from(root.ownerDocument.styleSheets)){
    tick();if(sheet.disabled||!applies(sheet.media?.mediaText))continue;
    const rules=rulesOf(sheet);if(rules){active.add(sheet);try{css+=visit(rules,0);}finally{active.delete(sheet);}}
  }
  return css;
}
