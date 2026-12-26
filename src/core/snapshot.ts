import {contextLost,finishDrawing} from '../output/context-loss.js';
import {normalizeWatermark,type PreparedWatermark} from '../output/watermark.js';
import {planLayout,type LayoutPlan,type LayoutOptions,type RasterSize,type SvgSize} from '../geometry/layout.js';
import type { SvgRenderer, VerifiedSvg } from '../engine/contract.js';
import { CaptureError } from '../errors.js';
import { createOperation, type ManagedOperation, type OperationOptions } from '../lifecycle/operation.js';
import type { Diagnostic, Rect, WatermarkOptions } from '../types.js';
export interface Verification { status: 'complete'; diagnostics: readonly Diagnostic[] }
export interface SnapshotMeta extends Verification {
  readonly snapshotId: string;
  readonly capturedDpr: number;
  readonly sourceRect: Readonly<Rect>;
  readonly startedAt: number;
  readonly completedAt: number;
}
export interface OutputMeta extends SnapshotMeta {
  readonly width: number; readonly height: number; readonly unit: 'px' | 'css-px' | 'mm';
  readonly cropRect?:Readonly<Rect>; readonly watermarkRect?:Readonly<Rect>;
  readonly mime: string | null; readonly contentRect: Readonly<Rect>;
}
export interface CaptureOutput<T> { readonly value: T; readonly meta: OutputMeta }
export type RasterOptions = OperationOptions & LayoutOptions<RasterSize> & {watermark?:WatermarkOptions|null};
export type SvgOptions = OperationOptions & Omit<LayoutOptions<SvgSize>,'crop'> & {crop?:never;watermark?:WatermarkOptions|null};
export type BlobOptions = (SvgOptions & {format:'svg';quality?:never}) | (RasterOptions & (
 {format?:'png';quality?:never} | {format:'jpeg'|'webp';quality?:number}
));
export interface InternalSnapshot {
  readonly meta: SnapshotMeta;
  toSvg(options?: SvgOptions): Promise<CaptureOutput<string>>;
  toCanvas(options?: RasterOptions): Promise<CaptureOutput<HTMLCanvasElement>>;
  toBlob(options?: BlobOptions): Promise<CaptureOutput<Blob>>;
  dispose(): void;
}
const diagnosticCodes = new Set(['UNSUPPORTED_CONTENT','RESOURCE_FAILED','RESOURCE_UNVERIFIABLE','SYSTEM_FONT']);
export function sanitizedDiagnostics(values: readonly Diagnostic[]): readonly Diagnostic[] {
  return Object.freeze(values.map(value=> {
    const code=diagnosticCodes.has(value.code)?value.code:'RESOURCE_UNVERIFIABLE';
    const stage=['prepare','capture','output'].includes(value.stage)?value.stage:'capture';
    return Object.freeze({code,stage,message:code}) as Diagnostic;
  }));
}
export function safelyDispose(owner: {dispose():void} | undefined): void {
  try { owner?.dispose(); } catch { /* release other owners even when a foreign cleanup throws */ }
}
function discardCanvas(canvas: HTMLCanvasElement) { canvas.width=0;canvas.height=0; }
function checkOptions(options: object, allowed: string[]) {
  if (!options || typeof options!=='object' || Array.isArray(options) || Object.keys(options).some(key=>!allowed.includes(key))) throw new CaptureError('INVALID_OPTIONS','output');
}
function blobFormat(options: {format?:string;quality?:number}) {
  const format=options.format??'png', quality=options.quality??0.92;
  if (!['png','jpeg','webp','svg'].includes(format) ||
      (options.quality!==undefined && !['jpeg','webp'].includes(format)) ||
      typeof quality!=='number' || !Number.isFinite(quality) || quality<0 || quality>1)
    throw new CaptureError('INVALID_OPTIONS','output');
  return {format,mime:format==='svg'?'image/svg+xml':`image/${format}`,quality};
}
/** Every output plans layout against the immutable verified snapshot. */
export function createSnapshot(artifact: VerifiedSvg, engine: SvgRenderer, meta: SnapshotMeta, release: ()=>void): InternalSnapshot {
  const source=artifact.sourceSize;
  const layoutKeys=['size','fit','align','background','crop'];
  const layoutOptions=(options:RasterOptions|SvgOptions):LayoutOptions=>({size:options.size,fit:options.fit,align:options.align,background:options.background,crop:options.crop});
  let disposed=false, active:ManagedOperation|undefined;
  let owned: {artifact:VerifiedSvg;engine:SvgRenderer;release:()=>void}|undefined={artifact,engine,release};
  const abortHandlers=new WeakMap<ManagedOperation,()=>void>();
  // A consumer may retain a disposed snapshot; detach its large SVG and DOM owners.
  const releaseOnce=()=>{const current=owned;if(current){owned=undefined;current.release();}};
  const begin=(options:OperationOptions)=>{
    if(disposed)throw new CaptureError('DISPOSED','output');
    if(active)throw new CaptureError('BUSY','output');
    const op=createOperation('output',options);active=op;
    const aborted=()=>finish(op);abortHandlers.set(op,aborted);
    op.signal.addEventListener('abort',aborted,{once:true});return op;
  };
  const finish=(op:ManagedOperation)=>{
    op.close();
    const aborted=abortHandlers.get(op);if(aborted)op.signal.removeEventListener('abort',aborted);abortHandlers.delete(op);
    const unlock=()=>{if(active===op)active=undefined;if(disposed)releaseOnce();};
    if(op.pending)void op.drained().then(unlock);else unlock();
  };
  const outputMeta=(mime:string|null,plan:LayoutPlan,crop:boolean,watermark?:PreparedWatermark|null):OutputMeta=>Object.freeze({...meta,...plan.outputSize,mime,unit:plan.unit,contentRect:plan.contentRect,...(crop?{cropRect:plan.cropRect}:{}),...(watermark?{watermarkRect:watermark.box}:{})});
  const serialize=(plan:LayoutPlan,watermark?:PreparedWatermark|null)=>owned!.engine.serialize(owned!.artifact,plan,watermark);
  async function raster(op:ManagedOperation,plan:LayoutPlan,watermark?:PreparedWatermark|null,redraw={used:false},finish=false):Promise<HTMLCanvasElement> {
    const area=plan.outputSize;
    if(![area.width,area.height].every(n=>Number.isSafeInteger(n)&&n>0&&n<=8192)||area.width*area.height>32_000_000)
      throw new CaptureError('OUTPUT_LIMIT','output');
    // Draw once more after a lost GPU context instead of returning a blank image; encoding shares that one redraw.
    for(;;){
      let canvas:HTMLCanvasElement;
      try { canvas=await op.wait(()=>owned!.engine.render(owned!.artifact,op,plan,watermark),discardCanvas); }
      catch(error) {op.checkpoint();if(error instanceof CaptureError&&['OUTPUT_LIMIT','UNSUPPORTED_ENVIRONMENT'].includes(error.code))throw error;throw new CaptureError('ENGINE_FAILED','output');}
      if(canvas.width!==area.width||canvas.height!==area.height){discardCanvas(canvas);throw new CaptureError('OUTPUT_MISMATCH','output');}
      if(finish)try{await op.wait(()=>finishDrawing(canvas));}catch(error){discardCanvas(canvas);throw error;}
      if(!contextLost(canvas))return canvas;
      discardCanvas(canvas);if(redraw.used)throw new CaptureError('ENGINE_FAILED','output');redraw.used=true;
    }
  }
  async function encode(encoding:{format:string;mime:string;quality:number},op:ManagedOperation,plan:LayoutPlan,watermark?:PreparedWatermark|null):Promise<Blob> {
    const {mime,quality}=encoding,redraw={used:false};
    for(;;){
      const canvas=await raster(op,plan,watermark,redraw);let lost=false,encoded=false;
      try {
        const blob=await op.wait(()=>new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,mime,quality)));
        // The loss shows only after encoding has read the canvas.
        encoded=true;lost=contextLost(canvas);if(lost&&!redraw.used){redraw.used=true;continue;}
        if(lost||!blob||blob.type!==mime)throw new Error();return blob;
      } catch {op.checkpoint();throw new CaptureError(lost?'ENGINE_FAILED':'FORMAT_UNSUPPORTED','output');}
      finally {if(op.pending&&!encoded)void op.drained().then(()=>discardCanvas(canvas));else discardCanvas(canvas);}
    }
  }
  async function output<T>(options:OperationOptions,run:(op:ManagedOperation)=>Promise<CaptureOutput<T>>,discard?:(value:T)=>void) {
    const op=begin(options);
    try {
      op.checkpoint();const result=await run(op);
      try{op.checkpoint();}catch(error){discard?.(result.value);throw error;}
      return result;
    } finally {finish(op);}
  }
  async function withWatermark<T>(mark:ReturnType<typeof normalizeWatermark>,plan:LayoutPlan,op:ManagedOperation,run:(watermark:PreparedWatermark|null)=>Promise<T>):Promise<T> {
    let watermark:PreparedWatermark|null=null;
    try {
      if(mark&&mark.opacity>0){
        if(!owned!.engine.prepareWatermark)throw new CaptureError('UNSUPPORTED_ENVIRONMENT','output');
        watermark=await op.wait(()=>owned!.engine.prepareWatermark!(mark,plan,op),value=>value?.dispose());
      }
      return await run(watermark);
    }finally{if(watermark){const current=watermark;if(op.pending)void op.drained().then(()=>current.dispose());else current.dispose();}}
  }
  return Object.freeze({
    meta,
    async toSvg(options:SvgOptions={}) {
      checkOptions(options,['signal','timeoutMs','watermark',...layoutKeys]);
      const layout=layoutOptions(options),plan=planLayout(source,layout,'svg'),mark=normalizeWatermark(options.watermark),crop=layout.crop!==undefined;
      return output(options,op=>withWatermark(mark,plan,op,async watermark=>({value:serialize(plan,watermark),meta:outputMeta('image/svg+xml',plan,crop,watermark)})));
    },
    async toCanvas(options:RasterOptions={}) {
      checkOptions(options,['signal','timeoutMs','watermark',...layoutKeys]);
      const layout=layoutOptions(options),plan=planLayout(source,layout,'raster',meta.capturedDpr),mark=normalizeWatermark(options.watermark),crop=layout.crop!==undefined;
      return output(options,op=>withWatermark(mark,plan,op,async watermark=>({value:await raster(op,plan,watermark,undefined,true),meta:outputMeta(null,plan,crop,watermark)})),discardCanvas);
    },
    async toBlob(options:BlobOptions={}) {
      checkOptions(options,['signal','timeoutMs','format','quality','watermark',...layoutKeys]);const {format,mime,quality}=blobFormat(options);
      const layout=layoutOptions(options),plan=planLayout(source,layout,format==='svg'?'svg':'raster',meta.capturedDpr,format),mark=normalizeWatermark(options.watermark),crop=layout.crop!==undefined;
      return output(options,op=>withWatermark(mark,plan,op,async watermark=>format==='svg' ?
        {value:new Blob([serialize(plan,watermark)],{type:mime}),meta:outputMeta(mime,plan,crop,watermark)} :
        {value:await encode({format,mime,quality},op,plan,watermark),meta:outputMeta(mime,plan,crop,watermark)}));
    },
    dispose() {if(disposed)return;disposed=true;const op=active;if(op){op.cancel('DISPOSED');if(!op.pending)releaseOnce();}else releaseOnce();},
  });
}
