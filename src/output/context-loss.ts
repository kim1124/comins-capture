/**
 * A browser can lose its GPU process while it draws. The canvas then turns blank without an
 * exception, and a restored context reports no loss, so remember the event as well.
 */
const lost=new WeakSet<HTMLCanvasElement>(),sources=new WeakMap<HTMLCanvasElement,HTMLCanvasElement>();
export function watchContext(canvas:HTMLCanvasElement):HTMLCanvasElement {
 canvas.addEventListener?.('contextlost',()=>{lost.add(canvas);},{once:true});return canvas;
}
/** Reliable only after the browser has read the canvas, for example in toBlob(). */
export function contextLost(canvas:HTMLCanvasElement):boolean {
 const source=sources.get(canvas);
 return lost.has(canvas)||canvas.getContext?.('2d')?.isContextLost?.()===true||source!==undefined&&contextLost(source);
}
/**
 * Makes the browser finish drawing, so that contextLost() also sees a loss during the drawing.
 * Reading the canvas itself can show the loss too late; encoding one copied pixel does not.
 */
export async function finishDrawing(canvas:HTMLCanvasElement):Promise<void> {
 const probe=canvas.ownerDocument?.createElement('canvas');if(!probe)return;
 try{
  probe.width=probe.height=1;const context=probe.getContext('2d');if(!context)return;
  context.drawImage(canvas,0,0,1,1,0,0,1,1);await new Promise(resolve=>probe.toBlob(resolve));
 }catch{/* The drawn canvas stays valid when only this check is unavailable. */}
 finally{probe.width=probe.height=0;}
}
/** Passes a loss, also one that shows later, on to a canvas that was drawn from another one. */
export function inheritLoss(canvas:HTMLCanvasElement,source:HTMLCanvasElement):void {
 sources.set(canvas,source);
 // Remember a loss that shows now: releasing the source can reset its context.
 if(contextLost(source))lost.add(canvas);
}
