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
/** Passes a loss, also one that shows later, on to a canvas that was drawn from another one. */
export function inheritLoss(canvas:HTMLCanvasElement,source:HTMLCanvasElement):void {
 sources.set(canvas,source);
 // Remember a loss that shows now: releasing the source can reset its context.
 if(contextLost(source))lost.add(canvas);
}
