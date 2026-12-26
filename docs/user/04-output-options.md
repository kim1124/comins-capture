# Output Options

[한국어](../ko/04-output-options.md) · [Documentation index](../README.md)

All output methods return `{value, meta}` and reuse the same validated SVG.
`meta.mime` is the output type for toBlob and toSvg, and null for toCanvas.
Call methods sequentially before disposing the snapshot.

| Output | Size option | Default |
| --- | --- | --- |
| PNG/JPEG/WebP/Canvas | `{kind:'scale', value:number \| 'device'}` | CSS 1×; device uses the captured DPR |
| Raster | `{kind:'pixels', width, height}` | Positive integer pixels |
| Raster paper | `{kind:'paper', name, system?, orientation?, ppi?, marginMm?}` | ISO, portrait, 300 PPI, zero margins |
| SVG | `{kind:'css', width, height}` | Source CSS dimensions |
| SVG paper | `{kind:'paper', name, system?, orientation?, marginMm?}` | mm dimensions and matching numeric viewBox; no PPI |

## Crop and watermark

These options are available from 0.0.3 and are not part of 0.0.2 or earlier. See [browser support](08-browser-support.md) for the verified scope.

`toCanvas` and raster `toBlob` accept crop and watermark. SVG supports watermark only: `toSvg({crop})` and `toBlob({format:"svg",crop})` reject with `INVALID_OPTIONS/output` because clipped SVG retains out-of-region source data.

- `crop:{x,y,width,height}` uses snapshot-local CSS pixels, not document/screen coordinates or DPR pixels. Omission selects the full source. Fractions are retained; all values must be finite safe-range numbers, x/y nonnegative and width/height positive. Right/bottom must be within the source; exact edges are allowed. Null, missing/extra fields and out-of-bounds rectangles return `INVALID_OPTIONS/output`. No clamp or epsilon is applied.
- Default raster dimensions round each crop side with `floor(side*scale+0.5)`; SVG crop is rejected. A 640×420 source cropped to `{x:10.25,y:20.5,width:100.5,height:50.25}` gives 101×50 raster, 201×101 at 2×. A width or height that rounds to 0 returns `INVALID_OPTIONS/output`. `sourceRect` remains the full source.
- Each output has at most one text or image watermark. Omission/`null` removes the module-added overlay for that output. It does not remove marks already in the source. There is no setter, accumulated layer, repetition, rotation or arbitrary HTML/CSS.

| Option | Default | Range / meaning |
| --- | --- | --- |
| position | `{x:1,y:1}` | Each value 0–1; align the same normalized point of the inset viewport and watermark box |
| opacity | 0.25 | 0–1 |
| insetRatio | 0.02 | At least 0, below 0.5; relative to the shorter output side |
| text.fontSizeRatio | 0.04 | Above 0, at most 1; relative to the shorter output side |
| text.color | `#000000` | Only `#RGB` or `#RRGGBB` |
| image.widthRatio | 0.20 | Above 0, at most 1; relative to the shorter output side; original aspect ratio |

`kind:'text'` requires one line of 1–256 Unicode code points. Whitespace-only values, lone surrogates, C0/C1 controls, line/paragraph separators and directional controls are rejected. `<>&` remain literal text. Fixed generic sans-serif and actual measured glyph bounds are used, with no new webfont preparation or network request. Identical glyph pixels across OS/browser environments are not guaranteed.

`kind:'image'` requires a native Blob of PNG/JPEG/WebP bytes. URL/data/blob URL strings, HTMLImageElement, SVG and GIF are not accepted. Encoded size must be above 0 and at most 16,000,000 bytes; decoded natural dimensions must be at most 8192 per side and 32,000,000 pixels. Output does not call the resource resolver or network policy. Invalid options/Blob brand return `INVALID_OPTIONS/output`; unsupported MIME returns `RESOURCE_UNVERIFIABLE/output`; decode failure returns `RESOURCE_FAILED/output`; byte/natural-size limits return `OUTPUT_LIMIT/output`. MIME alone does not validate an image. Decoder-internal allocation limits are not guaranteed.

Version 0.0.3 uses magic-bytes.js 1.13.1 to match the first 64 encoded bytes of a nonzero-opacity image watermark against its declared PNG/JPEG/WebP MIME, then requires browser decoding and natural-size validation. A signature mismatch returns RESOURCE_UNVERIFIABLE/output. This is not complete structural validation or a guarantee against every polyglot.

Placement uses the final viewport, including paper margins, rather than contentRect. With `L=min(width,height)` and `inset=L*insetRatio`, x is `inset+(width-2*inset-markWidth)*position.x`; y follows the same rule. Units are raster px or SVG viewBox units, with 96/25.4 CSS px per mm for measurement. Visible box sides and text font size must each be at least one CSS pixel after conversion. Oversized marks return `INVALID_OPTIONS/output`; no truncation, wrapping or compression is applied.

Opacity 0 still validates structure, text, numbers and Blob brand/MIME/size, but skips reading, decode, measurement and composition. As with omitted/null marks, `watermarkRect` is absent. `cropRect` appears only for explicit crop and uses source CSS pixels. `watermarkRect` describes the composed box in output units; `contentRect` is the content rectangle after placement and clipping, in `meta.unit`.

```js
const marked = await snapshot.toBlob({
  format:'png', crop:{x:40,y:60,width:480,height:300},
  watermark:{kind:'text',text:'COMINS PREVIEW'},
});
const clean = await snapshot.toSvg({watermark:null});
```

Options are copied at output invocation; prepared marks are not cached in the snapshot. Run outputs sequentially: overlapping work returns BUSY. Cancellation, timeout and disposal retain ABORTED, TIMEOUT and DISPOSED; cancellation-ignoring decode/encode can retain the lock until cleanup finishes. Dispose the snapshot in finally; callers own returned Canvases and their Blob URLs. There is no API for tiled output, partial output or capture-level crop.

## Paper dimensions

Portrait dimensions below are in mm. Landscape swaps the two sides.

| Name | ISO (mm) | JIS (mm) |
| --- | --- | --- |
| A3 | 297×420 | 297×420 |
| A4 | 210×297 | 210×297 |
| A5 | 148×210 | 148×210 |
| B3 | 353×500 | 364×515 |
| B4 | 250×353 | 257×364 |
| B5 | 176×250 | 182×257 |

JIS values were corroborated against the public
[TAKEO JIS P0138 table](https://takeopaper.com/knowledge/specific) and
[FUJIFILM table](https://www.fujifilm.com/fb/ja/support/colorprint/howto/paper/size).
ISO values use the earlier comparison with the
[ISO 216:2007 preview](https://preview.sist.si/sist-preview/36631/c0883203ea25445c9992bb09343620c5/ISO-216-2007.pdf).
These are output-size presets, not certification of the entire paper standard.

Use lowercase `system:'jis'` for output options and uppercase `standard:'JIS'`
for the `paperSize()` helper. Raster pixels are rounded from mm×PPI÷25.4:
A4 at 300 PPI is 2480×3508 px. PPI does not rewrite file DPI metadata.
`marginMm` requires top/right/bottom/left; 10 mm at 300 PPI rounds to 118 px.

```js
const result = await snapshot.toBlob({
  format:'jpeg',
  size:{kind:'paper', name:'B4', system:'jis', orientation:'landscape'},
  background:'#fff',
});
// result.meta.width === 4299; result.meta.height === 3035
const svg = await snapshot.toSvg({size:{kind:'paper', name:'A4'}});
// svg.meta.width === 210; svg.meta.height === 297; svg.meta.unit === 'mm'
```

## Layout, formats, and limits

Layout applies source crop, output dimensions, margins, fit/alignment and then watermark.
`fit` defaults to contain; cover clips overflow and stretch scales each axis.
`align` defaults to `{x:0.5,y:0.5}` and accepts values from 0 to 1.

Background is transparent by default, except JPEG defaults to white. For
JPEG, transparent, null, and hex colors with an alpha below fully opaque are
rejected with INVALID_OPTIONS. Accepted colors are hex, the 16 lowercase basic
CSS color names, transparent, or null; arbitrary CSS functions/URLs are rejected.

JPEG/WebP quality defaults to 0.92. Do not specify quality for PNG/SVG.
WebP requires native support for the requested MIME. Unsupported encoders return
FORMAT_UNSUPPORTED without fallback. SVG contains foreignObject.

Each Canvas is limited to 8192 px per side and 32,000,000 px total. Exceeding
either limit returns OUTPUT_LIMIT; output is never downscaled automatically.
For the existing direct foreignObject/XHTML-div/CSS-zoom raster path, and for any
raster path that crops to less than the full source, when both
scales are at most 1 and at least one is below 1, the renderer fixes original
layout into a 1× Canvas before shrinking. From 0.0.3, a source
that exceeds these limits is drawn in up to 64 parts. OUTPUT_LIMIT can remain when one
output pixel would stand for about 8000 source pixels or more along one side or for more
than 32,000,000 source pixels in area, and remains when 64
parts are not enough. The final source crop retains the true fractional
dimensions; each operation clears its temporary Canvas in finally. Reciprocal
rendering without such a crop and effective-scale-1/upscale output remain unchanged.
SVG shrinking uses only the limited text correction described below. The caller owns returned
Canvases and application-created Blob URLs.

If the browser loses its GPU context during output, a Canvas turns blank without an error.
Where the browser supports `isContextLost()` on the 2D context or the `contextlost` event on the
Canvas, `toBlob()` checks for this after encoding and `toCanvas()` checks after the drawing has finished.
Each output is drawn again at most once, whether the loss shows while drawing or after encoding; another
loss is ENGINE_FAILED. A Canvas from `toCanvas()` can still be lost after it is returned. Listen for `contextlost` as soon as you receive it,
also check `isContextLost()` on its 2D context after you encode it, and run the output again if needed.

## Limited SVG shrinking text preservation

Since version 0.0.2, the module keeps eligible absolute-positioned single text
leaves and plain block paragraphs at their original shaping size, then geometrically shrinks its paint while
retaining the container's existing shadow and clipping path. This applies only
to the direct foreignObject SVG path when both effective CSS scales are below 1;
mm output is converted to CSS pixels before this decision. It does not embed a
PNG, enlarge text widths, force nowrap, or change font attributes.

Eligibility is deliberately narrow: horizontal LTR, one Text node, no element
children, padding, border, generated content, unsupported text effects, or original
transform/zoom chain. Absolute leaves require one original rendered line. Static
or relative block paragraphs may contain multiple lines, but require an ordinary
block ancestor chain. Flex/grid, table, inline, flow-root, float and multicolumn
contexts retain the previous path, as do mixed inline and RTL content. Captures
with floats, negative margins or paint effects outside element boxes, and leaves
overlapping non-ancestor elements, are also excluded to preserve paint order.
This does not calculate general CSS paint bounds. An inspection-budget overflow
skips normal-flow correction without adding a capture input limit. Earlier reflow
may remain on fallback paths. Original
used sizes are retained; ignored static insets stay inactive and capture checks
all line rectangles for source changes. Primitive text geometry and typography are
frozen during capture; output never rereads the original DOM. Default SVG,
effective-scale-1/upscale, reciprocal rendering and raster output are unaffected
by this text correction.

The serializer preserves zoom numeric precision, but exact cancellation in the
browser is not guaranteed at every scale. This remains a partial text-layout fix
with no general HTML-to-vector conversion guarantee.
Existing WebKit shadow/clip defects when externally enlarging the whole SVG remain
separate. General native Safari support is not established; see
[Browser support](08-browser-support.md).

### Crop coordinates and SVG restriction

Crop is supported only for raster output. Both SVG return paths reject any supplied crop with `INVALID_OPTIONS/output`. DOMRect and DOMRectReadOnly are rejected; pass a plain source-local CSS-pixel object. Before capture, when neither the target nor its ancestors use `transform` (including mirrors and half turns), `translate`, `rotate`, `scale` or `zoom`, and the selection is inside the target:

```js
const rootRect = target.getBoundingClientRect();
const rect = selection.getBoundingClientRect();
const crop = {x: rect.x - rootRect.x, y: rect.y - rootRect.y,
  width: rect.width, height: rect.height};
const output = await snapshot.toCanvas({crop});
```

Use coordinates measured at capture time with an existing snapshot. To output a changed layout, measure again and create a new capture. XML 1.0 forbidden watermark characters, including U+FFFE and U+FFFF, reject with `INVALID_OPTIONS/output`.
