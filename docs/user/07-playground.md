# Playground

[한국어](../ko/07-playground.md) · [Documentation index](../README.md)

This is the 0.0.3 Playground. Run `npm run dev` from the checkout and open `http://127.0.0.1:6004/`.
The server builds first and has no HMR. Rebuild after source changes.
Use CAPTURE_PORT for another port. The authored source sample is 640×420 CSS px.

1. Choose format, dimensions, fit and background.
2. Generate the image and inspect its reported size/unit and preview.
3. Save through the download link. Reset restores defaults and clears the result.

| Setting | Default | Try |
| --- | --- | --- |
| Format | PNG | JPEG, conditional WebP, foreignObject SVG |
| Size | CSS 1× | 2×, captured DPR, custom 800×600, paper |
| Paper | ISO portrait, 300 PPI, zero margin | ISO/JIS A3/A4/A5/B3/B4/B5, landscape, margins |
| Fit | contain | cover, stretch |
| Background | transparent | White, dark teal; JPEG defaults to white |
| SVG | CSS dimensions | Paper mm without PPI/DPR |
| Crop | Off | Source CSS px x/y/width/height; fields start at 40/60/480/300 |
| Watermark | None | One text or PNG/JPEG/WebP file Blob; opacity starts at 0.25 |
| Watermark position | Bottom right | Four corners or center, mapped to normalized position |
| Watermark size | Text 0.04; image 0.20 | fontSizeRatio or widthRatio relative to the final short edge, greater than 0 and at most 1 |
| Exclude static toolbar | Off | Only the independent flow-root `.capture-omit` area; unsupported controls remain rejected |

Controls use the public capture → validated SVG → output path. The displayed
API/code area reflects current options. Run/reset are disabled during work;
cancel is enabled. Success and failure both dispose the snapshot. A new run,
failure, reset or page teardown releases the previous URL, and failure clears
the previous success image.

The demo accepts its fixed sample, not arbitrary site URLs or user HTML.
Source is in playground/index.html, app.mjs and style.css. It demonstrates source crop, per-output text/image watermark and restricted element exclusion. Tiles and partial output remain unavailable. See [output options](04-output-options.md).

Version 0.0.3 was verified with automated regression suites; the Playground screen was not checked on the final source.

The following is historical UI evidence, not acceptance of 0.0.3. The cleaned Playground was checked in actual Chrome UA 154 on 2026-10-15 for
default/2×/custom PNG, A4 JPEG, JIS B4 landscape JPEG and mm SVG. Native Safari
was not rerun for that 0.0.1 candidate. See [verification limits](08-browser-support.md).

SVG crop is unsupported. Both toSvg and SVG Blob reject supplied crop with INVALID_OPTIONS/output. The Playground disables crop settings for SVG.
