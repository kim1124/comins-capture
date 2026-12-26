import {CaptureError,type CaptureStage} from '../errors.js';
const PROBE='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
/**
 * Decodes a data: image. When even a minimal one cannot load, the page itself blocks them,
 * usually with a Content Security Policy that has no `img-src data:`.
 */
export async function decodeImage(image:HTMLImageElement,view:Window & typeof globalThis,context:{checkpoint():void},stage:CaptureStage):Promise<void> {
  try{await image.decode();}
  catch(error){
    context.checkpoint();
    const probe=new view.Image();let blocked=false;
    try{probe.src=PROBE;await probe.decode();}catch{blocked=true;}finally{probe.removeAttribute('src');}
    context.checkpoint();
    if(blocked)throw new CaptureError('UNSUPPORTED_ENVIRONMENT',stage);
    throw error;
  }
}
