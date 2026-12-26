# Input and Resources

[한국어](../ko/05-resources.md) · [Documentation index](../README.md)

The target must be a positive-size HTMLElement connected to the current
document. Detached nodes, other documents, and whole body/documentElement
targets are rejected. Finish rendering, image decode, and framework flushes
before capture; keep the target stable until capture completes.

## Supported input boundary

Ordinary static text, flex, table, IMG, CSS/pseudo images, and declared web
fonts are processed within the validation boundary. This is not a guarantee
for every CSS property or element.

| Content | Contract |
| --- | --- |
| IMG / CSS / pseudo images | Loaded image and supported PNG/JPEG/WebP bytes |
| Web fonts | Readable font-face declarations and supported file bytes |
| SVG image resources | Supply a consumer-validated raster Blob through resolve |
| Forms, video, canvas, iframe, inline SVG, custom elements, open Shadow DOM | UNSUPPORTED_CONTENT |
| Other elements outside the allowed tags (`picture`, `kbd`, `wbr`, `details` and so on), elements with a `data-capture` attribute | UNSUPPORTED_CONTENT |
| fixed/sticky, moved scroll state, backdrop-filter, active animation | UNSUPPORTED_CONTENT |
| Capture-root transform/zoom, vertical writing | UNSUPPORTED_CONTENT |
| Ancestor scale, rotation, perspective or zoom | UNSUPPORTED_CONTENT; translation and size-preserving mirrors or half turns are allowed, but the output does not apply ancestor transforms |
| CSS custom properties | Resolved values are captured; `var()` left in a related scrollbar rule is UNSUPPORTED_CONTENT |
| `content-visibility:auto` | From 0.0.3, captured as displayed. An element that the browser has skipped keeps its placeholder size, so larger contents are clipped without an error. Scroll it into view first to capture all of it |
| Text shortened by `text-overflow` or `line-clamp` | Captured as shortened. The source text nodes change briefly and are restored, so a MutationObserver can run; a text selection is kept |
| Closed Shadow DOM | Unsupported; platform detection cannot be guaranteed |

Allowed tags: `div span p a b strong i em u s small sub sup br hr h1`–`h6`
`header footer main section article aside nav address blockquote pre code ul ol li
dl dt dd table caption colgroup col thead tbody tfoot tr td th img figure figcaption
time mark abbr cite q del ins label`. `style`, `script`, `link`, `meta`, `template` and
`noscript` are skipped.

## Element exclusion

Available from 0.0.3.

`capture(target,{exclude:['.toolbar']})` replaces matching subtrees with empty fixed-size boxes after complete inspection, resource preparation and SVG validation. It preserves measured layout space without mutating source DOM/styles. A different policy requires a new capture.

- `exclude?: readonly string[]` defaults to omission: at most 32 CSS selectors, each nonblank and at most 512 characters. The list is copied/frozen before ready; matches are resolved on the source after ready. Empty lists and no matches are no-ops. A matching display:none element creates no replacement box; the original id and class are removed from its clone, and scrollbar rules are collected from elements outside the exclusion. Nested matches merge into the outermost match. Invalid syntax or matching the capture root returns `INVALID_OPTIONS/prepare`.
- Targets require positive dimensions, static/relative positioning, zero margins and block/flow-root display. They must already establish an independent formatting context through flow-root or hidden/auto/scroll overflow on both axes. Existing zero-scroll requirements remain. The target and ancestors through the capture root require ordinary block/flow-root layout without transforms, zoom, floats, columns or vertical writing. Inline/table/flex/grid contexts return `UNSUPPORTED_CONTENT/prepare`. The new exclusion constraint does not extend beyond the capture root.
- Full input allowlists, source-change checks and resource policies still apply. Excluded input/button/canvas/Shadow DOM remain unsupported; excluded images still need resolver/network authorization. Exclusion does not bypass default-deny. Use static ordinary HTML for an example toolbar rather than buttons.
- When a box is replaced, original source classes using the engine's `c` plus digits namespace are rejected with UNSUPPORTED_CONTENT/prepare because generated style ownership would be ambiguous. When no box is replaced, such classes are renamed to unused names instead, but a scrollbar rule whose `[class...]` selector may depend on a renamed class is rejected with UNSUPPORTED_CONTENT/capture. Scrollbar rules keep only the selectors that match content outside the exclusion. A kept selector that names an id or class found only in excluded content, or that combines an attribute selector with a sibling combinator or unparsed syntax, is rejected with `UNSUPPORTED_CONTENT/capture`.
- Replacement boxes omit original id/class/title/alt, text, images, descendants and pseudo content. Text/images/styles shared with surviving nodes remain. This is output omission, not secure erasure or privacy anonymization of source pages, intermediate resources, fonts or accessible DOM.

## Network policy

Defaults are `network:'deny'` and `credentials:'omit'`. Already visible assets
may still need bytes for capture. This policy does not control the application's
own requests or side effects performed by its resolver.

```js
const snapshot = await capture(target, {
  resources:{network:'same-origin'},
});
try {
  const {value} = await snapshot.toBlob({format:'png'});
} finally {
  snapshot.dispose();
}
```

Alternatively allow exact origins with
`network:{origins:['https://assets.example.com']}`. Paths, queries and wildcards
are not allowlist entries. CORS, CSP, response and decode checks still apply;
redirects are rejected. `credentials:'same-origin'` never sends credentials to
cross-origin resources.

## Resolver ownership

```js
async function captureWithResources(target, cache) {
  return capture(target, {
    resources:{
      network:'deny',
      resolve:async ({url, signal}) => {
        if (signal.aborted) throw signal.reason;
        return cache.get(url);
      },
    },
  });
}
```

Here cache is an application-populated `Map<string, Blob>` keyed by absolute
URL. Resolve receives `{resourceRef, kind, url, signal}` with image/font kind,
and returns Blob or undefined. Undefined applies network policy; it does not
skip the resource successfully. Honor signal in any asynchronous work.
The caller must dispose the returned snapshot.

Capture skips disabled stylesheets and inactive media rules when looking for
fonts. With a family split by `unicode-range`, a plain paragraph containing
only A can skip a Hangul-only font file. Skipped files produce no resolver
call or embedded SVG font. Ranges containing U+0020 are kept because the space
glyph affects line height. Generated content, text transformations and
combining marks can require retaining all ranges. Every source of a selected
face still passes through validation. If a media change alters the selected
faces during capture, the operation fails with `SOURCE_CHANGED`.

Unreadable active stylesheets, unverifiable FontFace declarations, and local() font
sources are rejected. Every capture includes a SYSTEM_FONT
diagnostic, whichever fonts it uses, because system and fallback fonts depend on
the environment; matching glyphs across browsers are not guaranteed.

### `data:` resources and CSP

From 0.0.3, base64 `data:` images and fonts are read without a request, so they work
with `network:'deny'`. A resolver still runs first. The size limits and type checks are
the same as for other resources. `data:` URLs without base64, and SVG images, are
rejected with RESOURCE_UNVERIFIABLE.

Capture and PNG, JPEG, WebP and Canvas output use `data:` images internally. If the page
has a CSP, allow `data:` in `img-src`, and in `font-src` when you use web fonts.
Blocked images fail with UNSUPPORTED_ENVIRONMENT.

## Limits and validation

| Resource | Limit |
| --- | --- |
| One prepared resource | 16,000,000 bytes |
| All prepared resources | 64,000,000 bytes |
| Input image / output Canvas | 8192 px per side; 32,000,000 px total |
| Inspected HTML nodes | 10,000 |

Being within a numeric limit does not guarantee memory availability or supported
content. SVG validation rejects scripts, event handlers, external references,
DOCTYPE/entities, and unverifiable CSS. It is not a general-purpose sanitizer
for arbitrary SVG input. See [errors](06-lifecycle-errors.md).

Resource limits are 16,000,000 bytes each and 64,000,000 bytes total. An `<img>` counts every time it appears, even with the same URL; CSS images and fonts count once per URL. Some browsers repeat a CSS image in the SVG for every element; a capture-stage SVG above 32,000,000 characters after resources are embedded returns `OUTPUT_LIMIT/capture`. Whitespace that takes up space, such as preserved spaces or a space between inline boxes, needs its web font even without other text; collapsed indentation alone does not. MIME parameters are ignored. Fonts served as `application/octet-stream` or a legacy font type are accepted when the file signature matches; images need a PNG, JPEG or WebP type whose bytes match it. Scrolling the page during preparation is allowed, including with `display:contents` elements, while a change inside the target still returns SOURCE_CHANGED. Content-Length and accumulated stream bytes reject overflow and cancel the reader. Resolver/memory Blobs are checked before preparation; consumer allocations and transport-internal buffering are outside this limit.
