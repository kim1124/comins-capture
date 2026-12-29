# Comins Capture

[한국어 가이드](https://github.com/kim1124/comins-capture/blob/main/docs/ko/01-quick-start.md) · [English guide](https://github.com/kim1124/comins-capture/blob/main/docs/user/01-quick-start.md)
· [Changelog](https://github.com/kim1124/comins-capture/blob/main/CHANGELOG.md) · [Comins website](https://comins-website.vercel.app/ko/capture/)

<a href="https://comins-website.vercel.app/ko/"><img src="https://comins-website.vercel.app/brand/comins-symbol.svg" width="64" height="64" alt="Comins brand website" /></a>

[![npm version](https://img.shields.io/npm/v/comins-capture)](https://www.npmjs.com/package/comins-capture)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/kim1124/comins-capture/blob/main/LICENSE)

Capture static HTML in the browser with vanilla JavaScript, React, Vue, or Svelte.
Export one snapshot as PNG, JPEG, Canvas, or foreignObject SVG at a chosen scale,
custom size, or ISO/JIS paper size. WebP requires native encoder support.

**Keywords:** HTML to image, DOM capture, element screenshot, PNG, JPEG, WebP, SVG, Canvas, paper size, crop, watermark, React, Vue, Svelte, TypeScript

## What's new in 0.0.3

- **Check resolver call counts.** Capture now skips inactive font rules and font ranges that cannot match the captured text.
  It keeps ranges containing `U+0020` because the space glyph affects line height. See [font selection](https://github.com/kim1124/comins-capture/blob/main/docs/user/05-resources.md).
- Added raster cropping, per-output text or image watermarks, and restricted block exclusion.
- Fixed captures that failed or drew the wrong image without an error.

See the [changelog](https://github.com/kim1124/comins-capture/blob/main/CHANGELOG.md).

## Installation

```sh
npm install comins-capture
```

This ESM-only package has no runtime dependencies or Node.js version requirement.
Use a browser bundler or import map to resolve `comins-capture`.

## Quick Start

Add this HTML before running the browser module. Keep controls outside the target.

```html
<section id="card" style="width:320px;padding:24px;background:#fff;color:#123">
  <h2>Static document</h2><p>Single PNG output</p>
</section>
```

```js
import {capture} from 'comins-capture';

const target = document.querySelector('#card');
if (!(target instanceof HTMLElement)) throw new Error('Missing capture target');
const snapshot = await capture(target);
try {
  const {value: blob, meta} = await snapshot.toBlob({
    format: 'png', size: {kind: 'paper', name: 'A4', ppi: 300}, background: '#fff',
  });
  const preview = new Image(320);
  preview.alt = `Captured card (${meta.width} × ${meta.height} px)`;
  const url = URL.createObjectURL(blob);
  preview.src = url;
  document.body.append(preview);
  addEventListener('pagehide', () => URL.revokeObjectURL(url), {once: true});
} finally {
  snapshot.dispose();
}
```

`toBlob()` returns `{value, meta}`. A4 at 300 PPI is 2480×3508 px.
Images and web fonts may require a resolver or explicit origin policy. See the [complete quick start](https://github.com/kim1124/comins-capture/blob/main/docs/user/01-quick-start.md) for downloads and cleanup.

## Choose a framework

| Framework | Readiness and ownership | Guide |
| --- | --- | --- |
| Vanilla JavaScript | Connected HTMLElement and application cleanup | [Vanilla](https://github.com/kim1124/comins-capture/blob/main/docs/user/03-frameworks.md#vanilla-javascript) |
| React | ref, user event, effect cleanup; fresh owner per StrictMode setup | [React](https://github.com/kim1124/comins-capture/blob/main/docs/user/03-frameworks.md#react) |
| Vue | ref, nextTick and onUnmounted | [Vue](https://github.com/kim1124/comins-capture/blob/main/docs/user/03-frameworks.md#vue) |
| Svelte | bind:this, tick and onDestroy | [Svelte](https://github.com/kim1124/comins-capture/blob/main/docs/user/03-frameworks.md#svelte) |

All frameworks import from `comins-capture`. The root import and paper calculations work without a DOM.
Capture needs a browser. The repository has a [session helper example](https://github.com/kim1124/comins-capture/blob/main/examples/frameworks/session.mjs) to copy; it is not a package export.

## Features

![PNG of the authored statement fixture including text, table, shadows and clipping](https://raw.githubusercontent.com/kim1124/comins-capture/main/docs/assets/capture-statement.png)

The published Capture 0.0.3 package exported this PNG. See [preview provenance](https://github.com/kim1124/comins-capture/blob/main/docs/assets/README.md) for the fixture, runtime, and limits.

- **Output:** PNG, JPEG, foreignObject SVG, Canvas, or native-supported WebP. Export several formats from one snapshot.
- **Size:** scale, device DPR, custom size, or [ISO/JIS paper](https://github.com/kim1124/comins-capture/blob/main/docs/user/04-output-options.md) with margins and orientation. Raster paper defaults to 300 PPI.
- **Layout:** contain, cover, stretch, alignment and backgrounds.
- **Crop and watermark:** crop raster output and add one text or image watermark per output. SVG rejects cropping.
- **Block exclusion:** replace matching independent blocks with empty boxes of the same size.
- **[Resources](https://github.com/kim1124/comins-capture/blob/main/docs/user/05-resources.md) and [lifecycle](https://github.com/kim1124/comins-capture/blob/main/docs/user/06-lifecycle-errors.md):** default-deny network access, explicit origins or a Blob resolver, cancellation, timeout and disposal.

The target is ordinary static HTML. Tiles, partial output, full-page capture,
Shadow DOM, form/scroll state and PDF are outside 0.0.3.

## Browser support and limits

- The authored 0.0.3 regression suites passed in installed Chrome 159 and native Safari 27.3.1, except four `content-visibility` cases that timed out in Safari with the screen locked. These results do not establish support for every browser, version, or stylesheet. The [support guide](https://github.com/kim1124/comins-capture/blob/main/docs/user/08-browser-support.md) lists the results and open items.
- Edge, Firefox, physical mobile devices, low-end systems and long-duration memory are unverified. Broad CSS and full-image pixel equality are not guaranteed.
- SVG output uses foreignObject. Shrinking HTML into a smaller SVG can change its layout, and WebKit can misdraw shadows and clipping when the SVG is enlarged outside Capture.
- Each Canvas is limited to 8192 px per side and 32,000,000 px total. See [output options](https://github.com/kim1124/comins-capture/blob/main/docs/user/04-output-options.md).

## Documentation

The npm package includes the user guides. Maintainer documents are only in the repository.

- Quick start: [한국어](https://github.com/kim1124/comins-capture/blob/main/docs/ko/01-quick-start.md) · [English](https://github.com/kim1124/comins-capture/blob/main/docs/user/01-quick-start.md)
- API reference: [한국어](https://github.com/kim1124/comins-capture/blob/main/docs/ko/09-public-api.md) · [English](https://github.com/kim1124/comins-capture/blob/main/docs/user/09-public-api.md)
- [Documentation index](https://github.com/kim1124/comins-capture/blob/main/docs/README.md) · [Core concepts](https://github.com/kim1124/comins-capture/blob/main/docs/user/02-core-concepts.md) · [Earlier release notes](https://github.com/kim1124/comins-capture/blob/main/CHANGELOG.md#002---2026-10-24)

## Run the Playground locally

Building the repository requires Node.js 24 or later.

```sh
git clone https://github.com/kim1124/comins-capture.git
cd comins-capture
npm ci --ignore-scripts
npm run verify
npm run dev
```

Open [the Capture Playground](http://127.0.0.1:6004). See the [Playground guide](https://github.com/kim1124/comins-capture/blob/main/docs/user/07-playground.md) for port and rebuild options. `node examples/geometry.mjs` runs without a DOM.

## Development

See the [contribution guide](https://github.com/kim1124/comins-capture/blob/main/CONTRIBUTING.md), [repository guide](https://github.com/kim1124/comins-capture/blob/main/docs/development/repository-guide.md),
[release preparation](https://github.com/kim1124/comins-capture/blob/main/docs/development/releasing.md) and [verification history](https://github.com/kim1124/comins-capture/blob/main/docs/development/verification-history.md).

## License and support

[MIT](https://github.com/kim1124/comins-capture/blob/main/LICENSE) · [Third-party notices](https://github.com/kim1124/comins-capture/blob/main/THIRD_PARTY_NOTICES.md) ·
[Issues](https://github.com/kim1124/comins-capture/issues) · [Security policy](https://github.com/kim1124/comins-capture/blob/main/SECURITY.md)

The build bundles a pinned, minimally modified SnapDOM 3.2.0 engine and the magic-bytes.js 1.13.1 modules.
