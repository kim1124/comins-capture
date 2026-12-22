# Public API Reference

[한국어](../ko/09-public-api.md) · [Documentation index](../README.md)

This describes the public API of 0.0.3. The `exclude`, `crop` and `watermark` options are available from 0.0.3. Import only from `comins-capture`. Runtime exports are exactly capture,
CaptureError and paperSize. Internal modules and engine types are not public.

## capture(target, options?)

```ts
capture(target: HTMLElement, options?: CaptureOptions): Promise<CaptureSnapshot>
```

| Option | Default | Contract |
| --- | --- | --- |
| signal | None | AbortSignal; cancellation returns ABORTED |
| timeoutMs | 30000 | Positive number, at most 2147483647 ms |
| exclude | Omitted | `readonly string[]`; at most 32 selectors of 512 characters each; [restricted independent blocks](05-resources.md) |
| ready | None | `async ({signal}) => {}`; await application readiness |
| resources.network | deny | deny, same-origin, or `{origins:['https://assets.example.com']}` |
| resources.credentials | omit | omit or same-origin |
| resources.resolve | None | `async ({resourceRef,kind,url,signal}) => Blob \| undefined` |

Resolve kind is image/font. Undefined applies network policy. See
[resources](05-resources.md) for supported content and limits. Capture requires
a connected static HTMLElement in a browser; DOM-free package import is allowed.
There is no failure/partial-success option.

## CaptureSnapshot

| Member | Result / ownership |
| --- | --- |
| meta | snapshotId, capturedDpr, sourceRect, startedAt/completedAt, complete status, diagnostics |
| toSvg(options?) | `Promise<CaptureOutput<string>>` |
| toCanvas(options?) | `Promise<CaptureOutput<HTMLCanvasElement>>` |
| toBlob(options?) | `Promise<CaptureOutput<Blob>>`; PNG default, JPEG/WebP/SVG selectable |
| dispose() | Idempotent release and output cancellation |

Disposal also rejects in-flight synchronous SVG/SVG-Blob output with DISPOSED.
Internal owners remain until cancellation-ignoring work settles, then the
snapshot drops its SVG, renderer and cleanup references even if the consumer
retains the disposed snapshot. Previously returned outputs and metadata remain valid.

CaptureOutput is `{value, meta}`. Output meta adds width/height/unit, MIME and
contentRect, plus cropRect only for explicit crop (source CSS px) and watermarkRect only for a composed mark (output units). MIME is the output type for toBlob and toSvg, and null for toCanvas. Methods accept signal/timeoutMs and execute sequentially per
snapshot. BUSY rejects overlap; DISPOSED rejects use after release. The caller
owns returned Canvases and application-created Blob URLs.

Per-output crop, text/image watermark, sizing, fit, alignment, background and format-specific quality are defined in
[output options](04-output-options.md). There are no tile, partial or capture-level crop APIs.

## paperSize(name, options?)

```ts
paperSize(name: PaperName, options?: PaperOptions): Size
```

Pure DOM-free mm-to-pixel calculation. Names are A3/A4/A5/B3/B4/B5.
Defaults: standard ISO (or JIS), portrait (or landscape), ppi 300.
Invalid inputs throw RangeError. It does not validate the requested size
against a browser's available memory or promise printing quality.

```js
import {paperSize} from 'comins-capture';
paperSize('A4'); // {width:2480, height:3508}
paperSize('B4', {standard:'JIS', ppi:254}); // {width:2570, height:3640}
```

## CaptureError and types

CaptureError exposes code, prepare/capture/output stage, and a read-only
diagnostics array with the same information. The complete code
list and actions are in [lifecycle and errors](06-lifecycle-errors.md).

Public types: CaptureTarget, CaptureOptions, CaptureSnapshot, SnapshotMeta,
OutputMeta, CaptureOutput, RasterOptions, SvgOptions, BlobOptions, RasterSize,
SvgSize, Margins, ResourceOptions, ResourceKind, Size, Rect, CropOptions,
WatermarkPosition, WatermarkOptions, PaperName,
PaperOptions, NetworkPolicy, Diagnostic, CaptureErrorCode and CaptureStage.

SVG crop is unsupported. Both toSvg and SVG Blob reject supplied crop with INVALID_OPTIONS/output. The Playground disables crop settings for SVG.
