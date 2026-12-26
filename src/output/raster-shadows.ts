import {splitTopLevel} from './css-list.js';
const SVG='http://www.w3.org/2000/svg';
const HTML='http://www.w3.org/1999/xhtml';
type View=Window & typeof globalThis;
/**
 * How to draw an SVG image whose shadows WebKit reverses vertically on a canvas.
 * An ImageBitmap keeps them, but Safari then loses drop-shadow() filters, so with that
 * filter the offsets of simple shadows are reversed in advance instead.
 */
export type ShadowMode='direct'|'bitmap'|'offset';
export function shadowMode(svg:string,view:View):ShadowMode {
 if(!/(?:box|text)-shadow/i.test(svg))return 'direct';
 const root=new view.DOMParser().parseFromString(svg,'image/svg+xml').documentElement;let shadow=false,filter=false;
 const read=(style:CSSStyleDeclaration)=>{
  // Lengths tell a real shadow from none and from the initial keyword in engine resets.
  if(/\d/.test(style.boxShadow+style.textShadow))shadow=true;
  if(style.filter.includes('drop-shadow('))filter=true;
 };
 for(const element of root.querySelectorAll<HTMLElement>('[style*="shadow" i]'))read(element.style);
 for(const element of root.querySelectorAll('style')){
  const text=element.textContent??'';if(!/shadow/i.test(text))continue;
  const sheet=new view.CSSStyleSheet();sheet.replaceSync(text);
  for(const rule of sheet.cssRules)if(rule.type===1)read((rule as CSSStyleRule).style);
 }
 return shadow?filter?'offset':'bitmap':'direct';
}
let shadowsReversed:boolean|undefined;
/**
 * Whether this browser reverses shadows, tested by drawing one below a box. Only a real answer is
 * remembered: a page can block the test image or lack a feature that another document has.
 */
export async function reversesShadows(view:View):Promise<boolean> {return (shadowsReversed??=await testShadows(view))??false;}
async function testShadows(view:View):Promise<boolean|undefined> {
 if(!view.OffscreenCanvas||!view.createImageBitmap)return;
 const image=new view.Image();
 image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="${SVG}" width="8" height="24"><foreignObject width="8" height="24"><div xmlns="${HTML}" style="width:8px;height:24px;overflow:hidden"><div style="margin-top:8px;width:8px;height:8px;background:#fff;box-shadow:0 8px 0 #000"></div></div></foreignObject></svg>`);
 try{
  await image.decode();const ctx=new view.OffscreenCanvas(8,24).getContext('2d',{willReadFrequently:true});if(!ctx)return;
  ctx.drawImage(image,0,0);const alpha=(y:number)=>ctx.getImageData(4,y,1,1).data[3]!;
  const above=alpha(4)>127,below=alpha(20)>127;return above===below?undefined:above;
 }catch{return;}finally{image.removeAttribute('src');}
}
/**
 * A shadow list with reversed vertical offsets, or undefined for inset or spread shadows.
 * Safari also ignores the transform that fits an uneven scale, so `scale` applies it to the offsets.
 */
export function reversedOffsets(value:string,scale:{x:number;y:number}={x:1,y:1}):string|undefined {
 const scaled=(offset:string,by:number)=>by===1?offset:offset.replace(/^-?[\d.]+(?:e[+-]?\d+)?/i,number=>String(Number((Number(number)*by).toFixed(4))));
 const result:string[]=[];
 for(const shadow of splitTopLevel(value,',')){
  const parts=splitTopLevel(shadow.trim(),' '),lengths=parts.flatMap((part,index)=>/^-?(?:\d|\.\d)/.test(part)?[index]:[]);
  if(lengths.length<2||parts.some(part=>part.toLowerCase()==='inset')||lengths[3]!==undefined&&parseFloat(parts[lengths[3]]!)!==0)return;
  const offset=scaled(parts[lengths[1]!]!,scale.y);
  parts[lengths[0]!]=scaled(parts[lengths[0]!]!,scale.x);
  parts[lengths[1]!]=offset[0]==='-'?offset.slice(1):'-'+offset;result.push(parts.join(' '));
 }
 return result.join(',');
}
/** Whether a color hides everything behind it. The browser reads it, because oklch() and others stay as written. */
function opaque(color:string,view:View):boolean {
 if(/^(?:rgb\([^,]+,[^,]+,[^,]+\)|#[\da-f]{3}|#[\da-f]{6})$/i.test(color.trim()))return true;
 if(!color||/currentcolor|^\s*(?:transparent|initial)\s*$/i.test(color))return false;
 const ctx=new view.OffscreenCanvas(1,1).getContext('2d',{willReadFrequently:true});if(!ctx)return false;
 // An unknown color keeps the transparent one.
 ctx.fillStyle='transparent';ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return ctx.getImageData(0,0,1,1).data[3]===255;
}
/** Adjusts the raster copy only. Reads the generated styles because the copy has no layout. */
export function adjustShadows(root:Element,mode:ShadowMode,view:View,scale?:{x:number;y:number}):void {
 const classes=new Map<string,CSSStyleDeclaration>();
 for(const element of root.querySelectorAll('style')){
  const sheet=new view.CSSStyleSheet();sheet.replaceSync(element.textContent??'');
  for(const rule of sheet.cssRules){const name=rule.type===1?/^\.(c\d+)$/.exec((rule as CSSStyleRule).selectorText)?.[1]:undefined;if(name)classes.set(name,(rule as CSSStyleRule).style);}
 }
 const read=(element:Element,name:string)=>{
  let value=(element as HTMLElement).style?.getPropertyValue(name)??'';
  if(!value)for(const item of element.classList)value=classes.get(item)?.getPropertyValue(name)||value;
  return value;
 };
 const colors=new Map<string,boolean>(),solid=(color:string)=>{let value=colors.get(color);if(value===undefined)colors.set(color,value=opaque(color,view));return value;};
 const shadow=(element:Element)=>/\d/.test(read(element,'box-shadow')+read(element,'text-shadow'));
 const set=(value:string)=>!['','none','initial'].includes(value);
 const elements=Array.from(root.getElementsByTagNameNS(HTML,'*')).filter(element=>element.localName!=='style') as HTMLElement[];
 if(mode==='offset'){
  // Transforms turn the reversal, so shadows inside them keep the browser result.
  const turned=new Set<Element>();
  for(const element of elements){
   if(element.parentElement&&turned.has(element.parentElement)||['transform','rotate','scale'].some(name=>set(read(element,name)))){turned.add(element);continue;}
   const text=read(element,'text-shadow'),box=read(element,'box-shadow'),filter=read(element,'filter');
   const textValue=/\d/.test(text)?reversedOffsets(text,scale):undefined;
   if(textValue)element.style.setProperty('text-shadow',textValue,'important');
   // Only an opaque box under no other effect was reversed exactly in Safari.
   const boxValue=/\d/.test(box)&&solid(read(element,'background-color'))&&['','1','initial'].includes(read(element,'opacity'))&&(!set(filter)||/^drop-shadow\((?:[^()]|\([^()]*\))*\)$/.test(filter))?reversedOffsets(box,scale):undefined;
   if(boxValue)element.style.setProperty('box-shadow',boxValue,'important');
  }
  return;
 }
 // The bitmap paints shadows through translucent boxes. The same opacity as a filter does not.
 const positioned=(element:Element)=>!['','static','initial'].includes(read(element,'position'));
 for(const element of elements){
  const opacity=read(element,'opacity');
  if(!opacity||!(Number(opacity)<1))continue;
  const inner=Array.from(element.querySelectorAll('*'));
  if(!shadow(element)&&!inner.some(shadow))continue;
  // A filter also positions absolute descendants; keep opacity when that would move one.
  if(!positioned(element)&&inner.some(item=>{
   if(read(item,'position')!=='absolute')return false;
   let parent=item.parentElement;while(parent&&parent!==element&&!positioned(parent))parent=parent.parentElement;
   return parent===element;
  }))continue;
  const filter=read(element,'filter');
  element.style.setProperty('filter',`${set(filter)?filter+' ':''}opacity(${opacity})`,'important');
  element.style.setProperty('opacity','1','important');
 }
}
