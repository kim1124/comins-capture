import type {EngineAdapter} from './contract.js';
import type {PreparedDom} from '../dom/prepare.js';
import {ignoredTags} from '../dom/inspect.js';
import {correctBorderColors,correctClonedStyle} from './style-corrections.js';
import {mapCssUrls} from '../resources/css.js';
import {CaptureError} from '../errors.js';
/** Some engines repeat a shared CSS image in every element style before deduplicating. */
const INLINE_IMAGE_LIMIT=128_000_000;
const SIZED=[['max-width','none'],['max-height','none'],['min-width','0'],['min-height','0'],['object-fit','fill']] as const;
/** Generated images always have their natural size; the engine fits them to the box or the font. */
function sizeImage(image:HTMLElement,size:readonly [number,number]):void {
  for(const [name,value] of [['width',`${size[0]}px`],['height',`${size[1]}px`],...SIZED] as const)image.style.setProperty(name,value);
  // A url() content copied to an ordinary element would replace that element with the image.
  image.parentElement!.style.setProperty('content','normal','important');
}
const cssText=(value:string)=>value.replace(/\\(?:([\da-f]{1,6})\s?|\n|([^]))/gi,(_,hex,char)=>hex?String.fromCodePoint(parseInt(hex,16)||0xfffd):char??'');
/** Rebuilds generated content that combines images with text or other images; the engine keeps only the first. */
function combineContent(content:string,element:HTMLElement,prepared:PreparedDom,inline:(data:string)=>void):void {
  const parts:(string|{url:string})[]=[];let rest=content.trim(),known=true;
  while(rest&&rest[0]!=='/'){
    const match=/^(?:"([^"\\]*(?:\\[^][^"\\]*)*)"|url\((?:"([^"\\]*(?:\\[^][^"\\]*)*)"|([^"'()\s\\]*))\))\s*/i.exec(rest);
    if(!match){known=false;break;}
    parts.push(match[1]!==undefined?cssText(match[1]):{url:cssText(match[2]??match[3]??'')});rest=rest.slice(match[0].length);
  }
  const image=parts.some(part=>typeof part!=='string');
  if(!known){if(image||/url\(/i.test(rest.replace(/"[^"\\]*(?:\\[^][^"\\]*)*"/g,'').split('/')[0]!))throw new CaptureError('UNSUPPORTED_CONTENT','capture');return;}
  if(!image||parts.length<2)return;
  element.replaceChildren();
  for(const part of parts){
    if(typeof part==='string'){element.append(part);continue;}
    const data=prepared.urls.get(part.url)??part.url,size=prepared.imageSizes.get(data);
    if(!size)throw new CaptureError('RESOURCE_UNVERIFIABLE','capture');
    inline(data);
    const child=element.ownerDocument.createElement('img');child.setAttribute('src',data);child.alt='';element.append(child);sizeImage(child,size);
  }
}
/**
 * The engine shortens the source text of text-overflow and line-clamp boxes while it copies them, which
 * collapses a selection inside. Returns a function that selects the same text again.
 */
function keepSelection(doc:Document):()=>void {
  const selection=doc.getSelection();
  if(!selection)return()=>{};
  const {anchorNode,anchorOffset,focusNode,focusOffset}=selection;
  return()=>{
    // A selection in other nodes was made during the capture.
    if(!anchorNode||!focusNode||selection.anchorNode!==anchorNode||selection.focusNode!==focusNode||selection.anchorOffset===anchorOffset&&selection.focusOffset===focusOffset)return;
    try{selection.setBaseAndExtent(anchorNode,anchorOffset,focusNode,focusOffset);}catch{/* The page changed the text. */}
  };
}
/** The engine serializes only. Its original image exporters are never retained. */
export function createDomAdapter(prepared:PreparedDom):EngineAdapter {
  return {
    async capture(source,context){
      context.checkpoint();
      // A literal specifier lets consumer bundlers include the fixed engine chunk.
      const {snapdom}=await import('./vendor/snapdom.mjs');
      const session=prepared.session;let inlined=0;
      const inline=(data:string)=>{if((inlined+=data.length)>INLINE_IMAGE_LIMIT)throw new CaptureError('OUTPUT_LIMIT','capture');};
      // Preserve the exact prepared resource bytes expected by SVG verification.
      const restoreSelection=keepSelection(source.ownerDocument);
      const result=await snapdom(source,{cache:false,invalidate:true,embedFonts:false,compress:false,dpr:1,scale:1,reconcile:false,
        plugins:[{name:'comins-prepared-dom',needs:'render',
          beforeClone(ctx){(ctx as unknown as {__comins:typeof session}).__comins=session;session.assertComplete();},
          resolveNode(node){
            if(ignoredTags.has(node.localName))return null;
            if(node.localName==='img')return session.shallowClone(node);
          },
          afterClone(ctx){
            session.assertComplete();if(!ctx.clone)throw new CaptureError('ENGINE_FAILED','capture');
            for(const el of [ctx.clone,...Array.from(ctx.clone.querySelectorAll('*'))]){
              // The engine resolves var() but can keep the consumed inline declarations.
              // Drop them; a remaining var() still fails the strict CSS walk below.
              const own=(el as HTMLElement).style;
              for(const name of Array.from(own))if(name.startsWith('--'))own.removeProperty(name);
              const origin=prepared.sources.get(el.getAttribute('data-comins-node')??'');if(origin)correctClonedStyle(origin,el as HTMLElement);
              const pseudo=el.getAttribute('data-snapdom-pseudo');
              if(pseudo){const owner=prepared.sources.get(el.parentElement?.closest('[data-comins-node]')?.getAttribute('data-comins-node')??'');if(owner){const style=owner.ownerDocument.defaultView!.getComputedStyle(owner,pseudo);correctBorderColors(style,el as HTMLElement);if(pseudo!=='::first-letter')combineContent(style.content,el as HTMLElement,prepared,inline);}}
              const size=el.localName==='img'&&el.parentElement?.hasAttribute('data-snapdom-pseudo')?prepared.imageSizes.get(el.getAttribute('src')??''):undefined;
              if(size)sizeImage(el as HTMLElement,size);
              // The engine forces nowrap on short generated text, which would also join
              // explicit line breaks. The generated class keeps the source value.
              if(el.hasAttribute('data-snapdom-pseudo')&&el.textContent?.includes('\n'))own.removeProperty('white-space');
              const style=el.getAttribute('style');if(style)el.setAttribute('style',mapCssUrls(style,url=>{const data=prepared.urls.get(url)??url;if(!prepared.allowed.has(data))throw new CaptureError('RESOURCE_UNVERIFIABLE','capture');inline(data);return data;}));
            }
          },beforeRender(){session.assertComplete();},afterRender(){session.assertComplete();},
        }],
      }).finally(restoreSelection);
      session.assertComplete();context.checkpoint();
      if(result.warnings.some(w=>w.code!=='reconcile-risk'))throw new CaptureError('RESOURCE_UNVERIFIABLE','capture');
      if(!result.url.startsWith('data:image/svg+xml'))throw new CaptureError('ENGINE_FAILED','capture');
      const box=source.getBoundingClientRect();
      const view=source.ownerDocument.defaultView!;
      const parsed=new view.DOMParser().parseFromString(decodeURIComponent(result.url.slice(result.url.indexOf(',')+1)),'image/svg+xml');
      const root=parsed.documentElement,objects=root.querySelectorAll('foreignObject');
      if(parsed.querySelector('parsererror')||objects.length!==1)throw new CaptureError('RESOURCE_UNVERIFIABLE','capture');
      // SnapDOM rounds its viewport; retain measured fractional CSS geometry.
      for(const el of [root,objects[0]!]){el.setAttribute('width',String(box.width));el.setAttribute('height',String(box.height));}
      root.setAttribute('viewBox',`0 0 ${box.width} ${box.height}`);
      return {svg:new view.XMLSerializer().serializeToString(parsed),sourceSize:{width:box.width,height:box.height},diagnostics:[],dispose(){}};
    },
  };
}
