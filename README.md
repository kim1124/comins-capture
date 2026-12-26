# Comins Capture

<a href="https://comins-website.vercel.app/ko/"><img src="https://comins-website.vercel.app/brand/comins-symbol.svg" width="64" height="64" alt="Comins brand website" /></a>

[Comins Brand](https://comins-website.vercel.app/ko/)

Browser-side static HTML capture for Vanilla JavaScript, React, Vue, and Svelte,
built on one TypeScript core and a pinned SnapDOM engine. Capture a connected
element once and export PNG, JPEG, Canvas, or foreignObject SVG at a requested
scale, custom size, or ISO/JIS paper size. WebP requires native encoder support.

[English docs](docs/README.md) · [한국어 가이드](docs/ko/01-quick-start.md)
· [Capture website](https://comins-website.vercel.app/ko/capture/)

## Installation

```sh
npm install comins-capture
```

The package is ESM only. From version 0.0.3, installing it adds no other packages
and sets no Node.js version requirement. A browser bundler or application-owned import map must resolve the
package root. There are no framework subpath packages or framework peer
dependencies. Your application supplies its framework runtime.

## Quick Start

Call capture after the target has rendered. Keep controls outside the target.

```js
import {capture} from 'comins-capture';

const target = document.querySelector('#card');
if (!(target instanceof HTMLElement)) throw new Error('Missing capture target');
const snapshot = await capture(target);
try {
  const {value: blob, meta} = await snapshot.toBlob({
    format:'png',
    size:{kind:'paper', name:'A4', ppi:300},
    background:'#fff',
  });
  // Use blob and meta.width/meta.height; A4 is 2480×3508 px at 300 PPI.
} finally {
  snapshot.dispose();
}
```

`toBlob()` returns `{value, meta}`. Applications own and revoke the Blob URLs
they create. Images and web fonts may require a resolver or explicit origin
policy. The [complete quick start](docs/user/01-quick-start.md) includes HTML,
download handling and cleanup.

Version 0.0.3 skips inactive font rules and font ranges that cannot
match the captured text. It keeps ranges containing U+0020, which affects line
height. Check [font selection](docs/user/05-resources.md)
before relying on a particular number of resolver calls.

## Features

Version 0.0.3 adds raster cropping, per-output text or image watermarks and
restricted block exclusion, and fixes captures that failed or drew the wrong
image without an error. See the [changelog](CHANGELOG.md).

![PNG of the authored statement fixture including text, table, shadows and clipping](docs/assets/capture-statement.png)

This is a real 620×560 PNG exported with version 0.0.2 in Chrome 158 on
2026-12-13, not a screenshot of the Playground. See [preview provenance](docs/assets/README.md)
for its fixture, runtime and evidence limits.

| Capability | What to try in the Playground |
| --- | --- |
| Single output | Generate and save PNG, JPEG, foreignObject SVG, or native-supported WebP. |
| Scale and custom size | Compare CSS 1×, 2×, captured device DPR and custom 800×600 output. |
| ISO/JIS paper | Select A3/A4/A5/B3/B4/B5, orientation and margins. Raster defaults to 300 PPI; SVG uses mm. |
| Layout and background | Compare contain, cover, stretch and backgrounds. APIs also expose alignment and encoder quality. |
| Crop and watermark | Crop raster output in source CSS pixels and add one text or image watermark per output. SVG rejects cropping. |
| Block exclusion | Replace matching independent blocks with empty boxes of the same size. |
| Snapshot reuse | Export several formats from one validated SVG without recapturing the source. |
| Resources and lifecycle | Use default-deny resources, explicit origins or a Blob resolver, cancellation, timeout and disposal. |

The target is ordinary static HTML. Tiles, partial output, full-page capture,
Shadow DOM, form/scroll state and PDF are outside 0.0.3. See
[input and resources](docs/user/05-resources.md).

## Choose a framework

| Framework | Readiness and ownership | Guide |
| --- | --- | --- |
| Vanilla JavaScript | Connected HTMLElement and application cleanup | [Vanilla](docs/user/03-frameworks.md#vanilla-javascript) |
| React | ref, user event, effect cleanup; fresh owner per StrictMode setup | [React](docs/user/03-frameworks.md#react) |
| Vue | ref, nextTick and onUnmounted | [Vue](docs/user/03-frameworks.md#vue) |
| Svelte | bind:this, tick and onDestroy | [Svelte](docs/user/03-frameworks.md#svelte) |

All frameworks import from `comins-capture`. Root import and paper calculation
are DOM-free; capture itself requires a browser. The session helper is example
code, not a public export.

## Guides and API

- [English quick start](docs/user/01-quick-start.md) · [한국어 시작하기](docs/ko/01-quick-start.md)
- [Documentation index](docs/README.md) · [Core concepts](docs/user/02-core-concepts.md)
- [Output and paper options](docs/user/04-output-options.md) · [Input and resources](docs/user/05-resources.md)
- [Lifecycle and errors](docs/user/06-lifecycle-errors.md) · [Playground](docs/user/07-playground.md)
- [Public API reference](docs/user/09-public-api.md) · [한글 API](docs/ko/09-public-api.md)

```js
import {paperSize} from 'comins-capture';
paperSize('A4'); // {width:2480, height:3508}; ISO, 300 PPI
paperSize('B4', {standard:'JIS', orientation:'landscape'});
```

Output options use `system:'jis'`; paperSize uses `standard:'JIS'`. PPI computes
pixels without rewriting file DPI metadata. SVG contains foreignObject and is
not a pure vector or design-tool interchange format.

## Run the Playground locally

Building the repository requires Node.js 24 or later.

```sh
git clone https://github.com/kim1124/comins-capture.git
cd comins-capture
npm ci --ignore-scripts
npm run verify
npm run dev
```

Open [the Capture Playground](http://127.0.0.1:6004). Override the port with
CAPTURE_PORT. The server has no HMR; rebuild after source changes. Reset restores
defaults and clears results. `node examples/geometry.mjs` runs without a DOM.

## Browser support and limits

Version 0.0.3 passed 12 authored regression suites in installed Chrome 159 at
DPR 1 and 2, and 11 of them in native Safari 27.3.1 at DPR 2. In the twelfth
suite, four `content-visibility` cases timed out because the Mac screen was
locked; they passed on an earlier source with the screen unlocked. On an
earlier source from 2026-12-23, Playwright WebKit 27.2 passed the suites, and
Playwright Chromium 156 passed all but one exact-pixel comparison of an integer
crop. These results do not establish support for every browser or stylesheet. See
[the support guide](docs/user/08-browser-support.md) for the scope and open items.

- Shrinking arbitrary HTML as SVG can change its layout, and WebKit can misdraw
  shadows and clipping when a whole SVG is enlarged outside Capture.
- Edge, Firefox and physical mobile devices are unverified. WebKit tests do not
  establish native Safari support.
- Broad CSS, low-end systems, long-duration memory and full-image pixel equality
  are not guaranteed.
- Each Canvas is limited to 8192 px per side and 32,000,000 px total. A larger
  source can still be shrunk when the output fits these limits. See
  [output options](docs/user/04-output-options.md).

## Repository guidance

The [contribution guide](https://github.com/kim1124/comins-capture/blob/main/CONTRIBUTING.md), [repository guide](https://github.com/kim1124/comins-capture/blob/main/docs/development/repository-guide.md)
and [release preparation](https://github.com/kim1124/comins-capture/blob/main/docs/development/releasing.md) are checkout-only
maintainer documents. Test records from earlier versions are in the
[verification history](https://github.com/kim1124/comins-capture/blob/main/docs/development/verification-history.md). User references are distributed with the package.

## License and support

[MIT](LICENSE) · [Changelog](https://github.com/kim1124/comins-capture/blob/main/CHANGELOG.md) ·
[Issues](https://github.com/kim1124/comins-capture/issues) ·
[Comins Brand](https://comins-website.vercel.app/ko/)

The build supplies a pinned, minimally modified SnapDOM 3.2.0 engine behind an
internal adapter, with upstream license and provenance. See
[third-party notices](THIRD_PARTY_NOTICES.md). Public declarations expose no engine types.
