import type {ResourceKind} from './resolve.js';
import {imageMimeMatches} from '../output/vendor/image-format.js';
const images=new Set(['image/png','image/jpeg','image/webp']);
const fonts=new Set(['font/woff2','font/woff','font/ttf','font/otf','application/font-woff']);
// Servers without a font mapping send these. Accept them only with a known signature.
const unspecificFonts=new Set(['application/octet-stream','binary/octet-stream','font/sfnt','application/font-sfnt','application/font-woff2','application/x-font-woff','application/x-font-woff2','application/x-font-ttf','application/x-font-truetype','application/x-font-otf','application/x-font-opentype']);
const signatures:Readonly<Record<string,string>>={'774f4632':'font/woff2','774f4646':'font/woff','4f54544f':'font/otf','00010000':'font/ttf','74727565':'font/ttf'};
/** Canonical type for the embedded data URI. Undefined means the resource must be rejected; bytes are still decoded later. */
export function resourceMime(kind:ResourceKind,declared:string,head:Uint8Array):string|undefined {
  const type=declared.split(';',1)[0]!.trim().toLowerCase();
  // The browser sniffs image bytes, so the declared type alone could admit GIF or SVG.
  if(kind==='image')return images.has(type)&&imageMimeMatches(head,type)?type:undefined;
  if(fonts.has(type))return type;
  if(!unspecificFonts.has(type))return undefined;
  return signatures[Array.from(head.subarray(0,4),byte=>byte.toString(16).padStart(2,'0')).join('')];
}
