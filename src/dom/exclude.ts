import {CaptureError} from '../errors.js';
import type {DomNode} from './inspect.js';

export interface ExcludedBox {readonly ref:string;readonly refs:ReadonlySet<string>;readonly width:number;readonly height:number;readonly display:string;readonly styles:readonly (readonly [string,string])[]}

/** Copy before readiness callbacks can change the caller's selector policy. */
export function exclusionOptions(value:unknown):readonly string[]|undefined {
 if(value===undefined)return undefined;
 const fail=():never=>{throw new CaptureError('INVALID_OPTIONS','prepare');};
 if(!Array.isArray(value)||value.length>32)return fail();
 const selectors:string[]=[];
 for(const selector of value){
  if(typeof selector!=='string'||!selector.trim()||selector.length>512)return fail();
  selectors.push(selector);
 }
 return Object.freeze(selectors);
}

/** Restrict the first release to independent block boxes, never intrinsic inline/baseline layout. */
export function excludedBoxes(root:HTMLElement,nodes:readonly DomNode[],selectors:readonly string[]=[]):readonly ExcludedBox[] {
 const invalid=():never=>{throw new CaptureError('INVALID_OPTIONS','prepare');};
 const unsupported=():never=>{throw new CaptureError('UNSUPPORTED_CONTENT','prepare');};
 const selected=new Set<Element>();
 try{for(const selector of selectors){if(root.matches(selector))return invalid();for(const el of root.querySelectorAll(selector))selected.add(el);}}
 catch(error){if(error instanceof CaptureError)throw error;return invalid();}
 // Inspection nodes are in preorder; propagate the selected ancestor once.
 const owners=new Map<Element,DomNode>(),members=new Map<DomNode,Set<string>>(),chosen:DomNode[]=[];
 for(const node of nodes){
  const ancestor=node.element.parentElement;
  const owner=ancestor?owners.get(ancestor):undefined;
  if(owner){owners.set(node.element,owner);members.get(owner)!.add(node.ref);}
  else if(selected.has(node.element)){chosen.push(node);owners.set(node.element,node);members.set(node,new Set([node.ref]));}
 }
 // Generated class ownership is ambiguous if the source already uses the engine namespace.
 if(chosen.length&&nodes.some(node=>Array.from(node.element.classList).some(name=>/^c\d+$/.test(name))))return unsupported();
 const view=root.ownerDocument.defaultView!;
 const checkedParents=new Set<Element>();
 return chosen.map(node=>{
  const el=node.element,s=view.getComputedStyle(el);
  if(!['block','flow-root'].includes(s.display)||!['static','relative'].includes(s.position)||
    !(s.display==='flow-root'||['hidden','auto','scroll'].includes(s.overflowX)&&['hidden','auto','scroll'].includes(s.overflowY)))return unsupported();
  const plain=(style:CSSStyleDeclaration)=>['transform','translate','rotate','scale','perspective','float'].every(key=>['','none'].includes(style.getPropertyValue(key)))&&style.zoom==='1'&&style.writingMode==='horizontal-tb'&&['','auto'].includes(style.columnCount)&&['','auto'].includes(style.columnWidth);
  if(!plain(s)||['top','right','bottom','left'].some(side=>Number.parseFloat(s.getPropertyValue(`margin-${side}`))!==0)||node.rect[2]!<=0||node.rect[3]!<=0)return unsupported();
  for(let parent=el.parentElement;parent&&!checkedParents.has(parent);parent=parent.parentElement){const style=view.getComputedStyle(parent);checkedParents.add(parent);if(!['block','flow-root'].includes(style.display)||!plain(style))return unsupported();if(parent===root)break;}
  const refs=members.get(node)!;
  // Only layout values survive. Identity, attributes, text and image styles do not.
  const styles=['position','top','right','bottom','left','clear','direction','writing-mode'].map(key=>Object.freeze([key,s.getPropertyValue(key)] as const));
  return Object.freeze({ref:node.ref,refs,width:node.rect[2]!,height:node.rect[3]!,display:s.display,styles:Object.freeze(styles)});
 });
}

/** Preserve duplicate references so identity checks reject ambiguous nodes. */
export function indexSvgNodes(parsed:Document):ReadonlyMap<string,readonly Element[]> {
 const byRef=new Map<string,Element[]>();
 for(const element of parsed.querySelectorAll('[data-comins-node]')){const ref=element.getAttribute('data-comins-node')!;const found=byRef.get(ref);if(found)found.push(element);else byRef.set(ref,[element]);}
 return byRef;
}

/** Called only after the complete source SVG passed the existing validator. */
export function redactExcludedSvg(parsed:Document,boxes:readonly ExcludedBox[],doc:Document,byRef=indexSvgNodes(parsed)):string {
 const view=doc.defaultView!,unsupported=():never=>{throw new CaptureError('UNSUPPORTED_CONTENT','capture');};
 for(const box of boxes){
  const matches=byRef.get(box.ref);if(!matches||matches.length!==1)return unsupported();
  const placeholder=parsed.createElementNS('http://www.w3.org/1999/xhtml','div');
  placeholder.setAttribute('data-comins-node',box.ref);
  const style=(placeholder as HTMLElement).style;
  for(const [key,value] of box.styles)if(value)style.setProperty(key,value);
  for(const [key,value] of Object.entries({display:box.display,'box-sizing':'border-box',width:`${box.width}px`,height:`${box.height}px`,'min-width':`${box.width}px`,'max-width':`${box.width}px`,'min-height':`${box.height}px`,'max-height':`${box.height}px`,margin:'0',padding:'0',border:'0',visibility:'hidden',overflow:'hidden'}))style.setProperty(key,value,'important');
  matches[0]!.replaceWith(placeholder);
 }
 const classes=new Set<string>();for(const el of parsed.querySelectorAll('[class]'))for(const name of el.classList)classes.add(name);
 for(const element of parsed.querySelectorAll('style')){
  const sheet=new view.CSSStyleSheet();sheet.replaceSync(element.textContent??'');const keep:string[]=[];
  for(const rule of Array.from(sheet.cssRules)){
   if(rule.type===5){keep.push(rule.cssText);continue;}
   if(rule.type!==1)return unsupported();
   const css=rule as CSSStyleRule,owned=/^\.(c\d+)(?:::(?:before|after))?$/.exec(css.selectorText);
   if(owned){if(classes.has(owned[1]!))keep.push(css.cssText);continue;}
   // Non-owned selectors cannot carry private pseudo content or resource bytes.
   const content=css.style.getPropertyValue('content');
   if(/url\s*\(/i.test(css.cssText)||content&&!['none','normal'].includes(content))return unsupported();
   keep.push(css.cssText);
  }
  element.textContent=keep.join('\n');
 }
 return new view.XMLSerializer().serializeToString(parsed);
}
