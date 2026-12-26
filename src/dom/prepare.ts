import {classAttribute,classPrefix,collectScrollbarCss,renameEngineClasses} from '../engine/scrollbar-css.js';
import type {DomInspection,DomNode} from './inspect.js';
import type {ResolvedResources} from '../resources/resolve.js';
import type {ManagedOperation} from '../lifecycle/operation.js';
import {CaptureError} from '../errors.js';
import {mapCssUrls} from '../resources/css.js';
import {decodeImage} from '../output/decode.js';
import {resourceMime} from '../resources/mime.js';
import {createExtensionSession,type ExtensionSession} from '../engine/snapdom-extension.js';
export interface PreparedDom {
  root:HTMLElement;session:ExtensionSession;urls:Map<string,string>;allowed:Set<string>;imageSizes:Map<string,readonly [number,number]>;fonts:readonly string[];
  nodes:WeakMap<Element,DomNode>;sources:Map<string,HTMLElement>;dispose():void;
}
async function dataUrl(blob:Blob,doc:Document):Promise<string> {
  return new Promise((resolve,reject)=>{const reader=new doc.defaultView!.FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new CaptureError('RESOURCE_FAILED','prepare'));reader.readAsDataURL(blob);});
}
export async function prepareDom(inspection:DomInspection,resources:ResolvedResources,op:ManagedOperation):Promise<PreparedDom> {
  const doc=inspection.root.ownerDocument,view=doc.defaultView!,urls=new Map<string,string>(),allowed=new Set<string>(),imageSizes=new Map<string,readonly [number,number]>(),nodes=new WeakMap<Element,DomNode>(),sources=new Map<string,HTMLElement>(),fonts:string[]=[];
  for(const n of inspection.nodes){nodes.set(n.element,n);sources.set(n.ref,n.element);}
  let bytes=0;
  for(const entry of inspection.resources){
    op.checkpoint();const blob=resources.get(entry.resourceRef);bytes+=blob.size*(entry.references??1);
    if(!blob.size||blob.size>16_000_000||bytes>64_000_000)throw new CaptureError('OUTPUT_LIMIT','prepare');
    const mime=resourceMime(entry.kind,blob.type,new Uint8Array(await blob.slice(0,64).arrayBuffer()));op.checkpoint();
    if(!mime)throw new CaptureError('RESOURCE_UNVERIFIABLE','prepare');
    const uri=await dataUrl(blob.type===mime?blob:blob.slice(0,blob.size,mime),doc);op.checkpoint();
    if(entry.kind==='image'){
      const image=new view.Image();image.src=uri;await decodeImage(image,view,op,'prepare');op.checkpoint();
      if(!image.naturalWidth||image.naturalWidth>8192||image.naturalHeight>8192||image.naturalWidth*image.naturalHeight>32_000_000)throw new CaptureError('OUTPUT_LIMIT','prepare');
      imageSizes.set(uri,[image.naturalWidth,image.naturalHeight]);
    }else if(entry.kind==='font'){
      // A face with several src fallbacks loads only the first usable source.
      // Verify each collected resource independently before inserting any rule.
      await new view.FontFace('CominsResourceValidation',`url("${uri}")`).load();op.checkpoint();
    }
    if(urls.has(entry.url)&&urls.get(entry.url)!==uri)throw new CaptureError('RESOURCE_UNVERIFIABLE','prepare');
    urls.set(entry.url,uri);allowed.add(uri);
  }
  for(const f of inspection.fonts){
    const src=mapCssUrls(f.src,url=>{const data=urls.get(url);if(!data)throw new CaptureError('RESOURCE_UNVERIFIABLE','prepare');return data;});
    const face=new view.FontFace(f.family.replace(/^['"]|['"]$/g,''),src,{style:f.style,weight:f.weight,stretch:f.stretch,...(f.range?{unicodeRange:f.range}:{})});
    await face.load();op.checkpoint();
    // CSSOM serializes descriptors; no string concatenation of consumer CSS.
    const sheet=new view.CSSStyleSheet();sheet.replaceSync('@font-face{}');const rule=sheet.cssRules[0] as CSSFontFaceRule;
    for(const [key,value] of Object.entries({'font-family':f.family,'font-style':f.style,'font-weight':f.weight,'font-stretch':f.stretch,'unicode-range':f.range,...f.metrics,src}))if(value)rule.style.setProperty(key,value);
    fonts.push(rule.cssText);
  }
  // Excluded content is absent from the output, so its scrollbar rules are too. A
  // kept rule that still names an excluded id or class fails instead of leaking it.
  // Renamed engine-namespace classes must not merge with a source class of the new name.
  // The engine also clones display:none elements, which the inspection does not list.
  const cloned=[inspection.root,...Array.from(inspection.root.querySelectorAll('[class]'))];
  const prefix=classPrefix(cloned.flatMap(element=>Array.from(element.classList)));
  const hidden=new Set(inspection.concealed),shown=inspection.nodes.map(node=>node.element).filter(element=>!hidden.has(element));
  const names=(list:Iterable<Element>)=>Array.from(list).flatMap(element=>[...(element.id?['#'+element.id]:[]),...Array.from(element.classList,name=>'.'+name)]);
  // Without a doctype names that differ only in ASCII case are the same name.
  const folded=(name:string)=>doc.compatMode==='BackCompat'?name.replace(/[A-Z]+/g,part=>part.toLowerCase()):name;
  const shownNames=new Set(hidden.size?names(shown).map(folded):[]);
  const privateNames=hidden.size?new Set(names(hidden).filter(name=>!shownNames.has(folded(name)))):undefined;
  const clones=new Map<Element,Element>();
  const session=createExtensionSession({scrollbarCss(source){
    if(source!==inspection.root)throw new CaptureError('ENGINE_FAILED','capture');
    // Only a kept rule that reads the class attribute needs the source value next to the engine class.
    for(const [original,clone] of clones)if(original.hasAttribute('class'))clone.setAttribute(classAttribute,original.getAttribute('class')!);
    const css=collectScrollbarCss(source,shown,()=>op.checkpoint(),privateNames,prefix,cloned,clones);
    if(!css.includes(classAttribute))for(const clone of clones.values())clone.removeAttribute(classAttribute);
    clones.clear();return css;
  },images:[...urls].filter(([,data])=>data.startsWith('data:image/')).map(([url,dataUrl])=>({url,dataUrl})),cloneShallow(source){
    if(source.nodeType!==1)throw new CaptureError('UNSUPPORTED_CONTENT','capture');
    const original=source as HTMLElement,clone=doc.createElement(original.localName);
    for(const attr of original.attributes)if(['id','class','title','lang','dir','colspan','rowspan','scope','span','start','reversed','type','alt','width','height'].includes(attr.name))clone.setAttribute(attr.name,attr.value);
    if(original.localName==='li'&&/^\s*[+-]?\d/.test(original.getAttribute('value')??''))clone.setAttribute('value',String((original as HTMLLIElement).value));
    // The engine keeps an empty shell for display:none; an excluded one must not carry attributes.
    if(hidden.has(original)&&original.ownerDocument.defaultView?.getComputedStyle(original).display==='none')for(const name of clone.getAttributeNames())clone.removeAttribute(name);
    // The engine generates .c<number> rules; a source class of that form would match them.
    renameEngineClasses(clone,prefix);
    if(!hidden.has(original))clones.set(original,clone);
    const node=nodes.get(original);if(node)clone.setAttribute('data-comins-node',node.ref);
    if(node?.image){const data=urls.get(node.image);if(!data)throw new CaptureError('RESOURCE_UNVERIFIABLE','capture');clone.setAttribute('src',data);}
    return clone;
  }},op);
  return {root:inspection.root,session,urls,allowed,imageSizes,fonts,nodes,sources,dispose(){session.dispose();clones.clear();urls.clear();sources.clear();allowed.clear();imageSizes.clear();fonts.length=0;}};
}
