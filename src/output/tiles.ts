import type {LayoutPlan} from '../geometry/layout.js';
import type {Rect,Size} from '../types.js';
import {CaptureError} from '../errors.js';
export const fitsCanvas=(size:Size)=>[size.width,size.height].every(n=>Number.isSafeInteger(n)&&n>0&&n<=8192)&&size.width*size.height<=32_000_000;
const TILE_LIMIT=64,GRID=64;
export interface Tile {readonly output:Rect;readonly source:Rect}
/**
 * Source areas to draw one after another when the whole source does not fit one canvas.
 * Outputs meet at whole pixels. Sources overlap, because shrinking reads neighboring
 * pixels, and start on a common grid, so every tile samples them alike.
 */
export function sourceTiles(plan:LayoutPlan,source:Size):readonly Tile[] {
 const axis=(at:'x'|'y',size:'width'|'height',scale:number,wide:boolean)=>{
  const {cropRect:crop,clipRect:clip,drawRect:draw}=plan;
  const start=Math.max(0,Math.floor(Math.max(clip[at],draw[at]))),end=Math.min(plan.outputSize[size],Math.ceil(Math.min(clip[at]+clip[size],draw[at]+draw[size])));
  const margin=wide?Math.max(GRID,Math.ceil(4/scale)):GRID,total=Math.ceil(source[size]);
  return (count:number)=>count>end-start?undefined:Array.from({length:count},(_,index)=>{
   const from=start+Math.floor((end-start)*index/count),to=start+Math.floor((end-start)*(index+1)/count);
   const read=(output:number)=>crop[at]+(output-draw[at])/scale;
   const low=Math.max(0,Math.floor((Math.max(crop[at],read(from))-margin)/GRID)*GRID),high=Math.min(total,Math.ceil(Math.min(crop[at]+crop[size],read(to))+margin));
   return {from,length:to-from,low,span:high-low};
  });
 };
 // Extreme shrinking leaves no room for the wide overlap around a single output pixel.
 for(const wide of [true,false]){
  const split=(parts:ReturnType<typeof axis>)=>Array.from({length:TILE_LIMIT},(_,index)=>{
   const list=parts(index+1);return list?.every(part=>part.span>=1)?{list,span:Math.max(...list.map(part=>part.span))}:undefined;
  });
  const columns=split(axis('x','width',plan.scaleX,wide)),rows=split(axis('y','height',plan.scaleY,wide));
  // The fewest parts that fit, out of every combination within the limit.
  let best:readonly Tile[]|undefined,count=TILE_LIMIT+1;
  columns.forEach((xs,nx)=>rows.forEach((ys,ny)=>{
   const total=(nx+1)*(ny+1);if(!xs||!ys||total>=count||!fitsCanvas({width:xs.span,height:ys.span}))return;
   count=total;best=ys.list.flatMap(y=>xs.list.map(x=>({output:{x:x.from,y:y.from,width:x.length,height:y.length},source:{x:x.low,y:y.low,width:x.span,height:y.span}})));
  }));
  if(best)return best;
 }
 throw new CaptureError('OUTPUT_LIMIT','output');
}
