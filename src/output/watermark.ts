import {CaptureError} from '../errors.js';
import {decodeImage} from './decode.js';
import type {LayoutPlan} from '../geometry/layout.js';
import type {ManagedOperation} from '../lifecycle/operation.js';
import type {Rect,WatermarkOptions} from '../types.js';
import {imageMimeMatches} from './vendor/image-format.js';
const SVG='http://www.w3.org/2000/svg';
const fail=():never=>{throw new CaptureError('INVALID_OPTIONS','output');};
function fields(value:unknown,keys:readonly string[]):asserts value is Record<string,unknown> {
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.includes(key)))fail();
}
function ratio(value:unknown,min:number,max:number,exclusive=false):number {
 if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||(exclusive&&value===min))return fail();return value;
}
interface Base {readonly position:Readonly<{x:number;y:number}>;readonly opacity:number;readonly insetRatio:number}
export type NormalizedWatermark = Base & (
 {readonly kind:'text';readonly text:string;readonly fontSizeRatio:number;readonly color:string}|
 {readonly kind:'image';readonly source:Blob;readonly widthRatio:number}
);
/** Copy all caller-controlled data synchronously before the first asynchronous boundary. */
export function normalizeWatermark(value:WatermarkOptions|null|undefined):NormalizedWatermark|null {
 if(value===undefined||value===null)return null;
 fields(value,['kind','position','opacity','insetRatio',...(value.kind==='text'?['text','fontSizeRatio','color']:value.kind==='image'?['source','widthRatio']:[])]);
 const position=value.position===undefined?{x:1,y:1}:value.position;
 fields(position,['x','y']);
 const base={position:Object.freeze({x:ratio(position.x,0,1),y:ratio(position.y,0,1)}),opacity:ratio(value.opacity===undefined?.25:value.opacity,0,1),insetRatio:ratio(value.insetRatio===undefined?.02:value.insetRatio,0,.5)};
 if(base.insetRatio===.5)fail();
 if(value.kind==='text'){
  const text=value.text,color=value.color===undefined?'#000000':value.color;
  if(typeof text!=='string'||!text.trim()||[...text].length>256||/[\ufffe\uffff\u0000-\u001f\u007f-\u009f\u2028\u2029\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(text)||/[\ud800-\udfff]/u.test(text)||typeof color!=='string'||!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color))fail();
  return Object.freeze({...base,kind:'text',text,color,fontSizeRatio:ratio(value.fontSizeRatio===undefined?.04:value.fontSizeRatio,0,1,true)});
 }
 if(value.kind!=='image')return fail();
 let source:Blob,size:number,type:string;
 try {
  size=Object.getOwnPropertyDescriptor(Blob.prototype,'size')!.get!.call(value.source) as number;
  type=Object.getOwnPropertyDescriptor(Blob.prototype,'type')!.get!.call(value.source) as string;
  source=Blob.prototype.slice.call(value.source,0,size,type);
 }catch{return fail();}
 if(!['image/png','image/jpeg','image/webp'].includes(type))throw new CaptureError('RESOURCE_UNVERIFIABLE','output');
 if(size<=0||size>16_000_000)throw new CaptureError('OUTPUT_LIMIT','output');
 return Object.freeze({...base,kind:'image',source,widthRatio:ratio(value.widthRatio===undefined?.2:value.widthRatio,0,1,true)});
}
export interface PreparedWatermark {
 readonly box:Readonly<Rect>;readonly opacity:number;
 readonly kind:'text'|'image';readonly fontSize?:number;readonly baseline?:Readonly<{x:number;y:number}>;
 readonly text?:string;readonly color?:string;readonly dataUri?:string;
 dispose():void;
}
function placement(width:number,height:number,plan:LayoutPlan,input:NormalizedWatermark):Readonly<Rect> {
 const factor=plan.unit==='mm'?96/25.4:1,{width:w,height:h}=plan.outputSize,inset=Math.min(w,h)*input.insetRatio;
 if(![width,height].every(value=>Number.isFinite(value)&&value*factor>=1)||width>w-2*inset||height>h-2*inset)fail();
 return Object.freeze({x:inset+(w-2*inset-width)*input.position.x,y:inset+(h-2*inset-height)*input.position.y,width,height});
}
/** No resolver, remote URL, source DOM, or webfont preparation is used by output overlays. */
export async function prepareWatermark(input:NormalizedWatermark|null,plan:LayoutPlan,doc:Document,op:ManagedOperation):Promise<PreparedWatermark|null> {
 op.checkpoint();if(!input||input.opacity===0)return null;
 const view=doc.defaultView;if(!view)throw new CaptureError('UNSUPPORTED_ENVIRONMENT','output');
 const factor=plan.unit==='mm'?96/25.4:1,short=Math.min(plan.outputSize.width,plan.outputSize.height);
 if(input.kind==='text'){
  const fontSize=short*input.fontSizeRatio;if(fontSize*factor<1)fail();
  const canvas=doc.createElement('canvas');
  try {
   const ctx=canvas.getContext('2d');if(!ctx)throw new CaptureError('UNSUPPORTED_ENVIRONMENT','output');
   ctx.font=`${fontSize*factor}px sans-serif`;ctx.direction='ltr';ctx.textAlign='left';ctx.textBaseline='alphabetic';
   const metrics=ctx.measureText(input.text),left=metrics.actualBoundingBoxLeft/factor,ascent=metrics.actualBoundingBoxAscent/factor;
   const box=placement((metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight)/factor,(metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent)/factor,plan,input);
   op.checkpoint();return {kind:'text',box,opacity:input.opacity,fontSize,text:input.text,color:input.color,baseline:Object.freeze({x:box.x+left,y:box.y+ascent}),dispose(){}};
  }finally{canvas.width=0;canvas.height=0;}
 }
 // The enclosing wait retains decode owners until late work settles after cancellation.
 return op.wait(async()=>{
  let dataUri='';const reader=new view.FileReader(),image=new view.Image();
  try{
   // Read once: a file can change between a signature check and a second read.
   const bytes=new Uint8Array(await input.source.arrayBuffer());op.checkpoint();
   if(!imageMimeMatches(bytes.subarray(0,64),input.source.type))throw new CaptureError('RESOURCE_UNVERIFIABLE','output');
   dataUri=await new Promise<string>((resolve,reject)=>{
    reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new CaptureError('RESOURCE_FAILED','output'));
    reader.onerror=reader.onabort=()=>reject(new CaptureError('RESOURCE_FAILED','output'));
    reader.readAsDataURL(new view.Blob([bytes],{type:input.source.type}));
   });op.checkpoint();
   const expected=`data:${input.source.type};base64,`;if(!dataUri.startsWith(expected))throw new CaptureError('RESOURCE_UNVERIFIABLE','output');
   image.src=dataUri;
   try{await decodeImage(image,view,op,'output');}catch(error){op.checkpoint();if(error instanceof CaptureError)throw error;throw new CaptureError('RESOURCE_FAILED','output');}
   op.checkpoint();const w=image.naturalWidth,h=image.naturalHeight;
   if(!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0)throw new CaptureError('RESOURCE_FAILED','output');
   if(w>8192||h>8192||w*h>32_000_000)throw new CaptureError('OUTPUT_LIMIT','output');
   const width=short*input.widthRatio,box=placement(width,width*h/w,plan,input);
   const prepared:PreparedWatermark={kind:'image',box,opacity:input.opacity,dataUri,dispose(){(this as {dataUri?:string}).dataUri=undefined;}};
   return prepared;
  }catch(error){op.checkpoint();if(error instanceof CaptureError)throw error;throw new CaptureError('RESOURCE_FAILED','output');}
  finally{reader.onload=reader.onerror=reader.onabort=null;image.onload=image.onerror=null;image.removeAttribute('src');dataUri='';}
 },prepared=>prepared.dispose());
}
/** Only module-owned structured fields become nodes; text is never parsed as markup. */
export function appendWatermark(root:Element,prepared:PreparedWatermark,doc:Document):void {
 const layer=doc.createElementNS(SVG,'g');layer.setAttribute('opacity',String(prepared.opacity));layer.setAttribute('style',`opacity:${prepared.opacity}!important;`);
 const element=doc.createElementNS(SVG,prepared.kind==='text'?'text':'image');
 const attrs=prepared.kind==='text'?{x:prepared.baseline!.x,y:prepared.baseline!.y,'font-size':prepared.fontSize!,'font-family':'sans-serif',fill:prepared.color!}:{...prepared.box,href:prepared.dataUri!,preserveAspectRatio:'none'};
 for(const [key,value] of Object.entries(attrs))element.setAttribute(key,String(value));
 if(prepared.kind==='text'){
  // Match Canvas measurement even when verified source rules target generic text.
  element.setAttribute('style',`font-family:sans-serif!important;font-size:${prepared.fontSize}px!important;font-weight:400!important;font-style:normal!important;font-stretch:normal!important;font-variant:normal!important;letter-spacing:normal!important;word-spacing:normal!important;white-space:pre!important;direction:ltr!important;unicode-bidi:isolate!important;text-anchor:start!important;fill:${prepared.color}!important;`);
  element.textContent=prepared.text!;
 }
 layer.append(element);root.append(layer);
}
export function watermarkSvg(prepared:PreparedWatermark,plan:LayoutPlan,doc:Document):string {
 const root=doc.createElementNS(SVG,'svg');root.setAttribute('width',String(plan.outputSize.width));root.setAttribute('height',String(plan.outputSize.height));root.setAttribute('viewBox',`0 0 ${plan.outputSize.width} ${plan.outputSize.height}`);
 appendWatermark(root,prepared,doc);return new doc.defaultView!.XMLSerializer().serializeToString(root);
}
