# Third-party notices

Comins Capture includes a modified internal copy of **@zumer/snapdom 3.2.0**, licensed under MIT.

- Upstream project: https://github.com/zumerlab/snapdom
- Source distribution: https://registry.npmjs.org/@zumer/snapdom/-/snapdom-3.2.0.tgz
- Included component: `dist/engine/vendor/snapdom.mjs`
- Original copyright and permission notice: `dist/engine/vendor/LICENSE`
- Exact source and generated-file hashes, version and modification record: `dist/engine/vendor/provenance.json`

Comins modifies nine functions in this fixed distribution to inject a call-owned shallow clone factory and prepared image lookup for CSS background/mask and pseudo content, to disable Material icon rasterization that would independently acquire fonts, and to collect vendor scrollbar/meter/progress/slider CSS per capture against its original inspected nodes instead of using a document-global CSS cache. Generated-content detection no longer reuses an answer keyed by stylesheet length or stops after 1,000 rules, the source `content-visibility` and borders are never changed, and boxes with `content-visibility: auto` or a container type count as independent formatting contexts. Only definitely unrelated rules are excluded; mixed and unknown selectors retain the original rule. The adapter also disables stock image compression to preserve prepared resource bytes. This is a Comins modification, not an upstream API or an upstream endorsement. Other acquisition paths require adapter restrictions and verification.

The original package is a development dependency used only as build input. Installing Comins Capture does not install it. TypeScript is a development tool and is not copied into the runtime component.

## magic-bytes.js 1.13.1

Capture includes the MIT-licensed runtime modules from https://github.com/LarsKoelpin/magic-bytes, supplied from https://registry.npmjs.org/magic-bytes.js/-/magic-bytes.js-1.13.1.tgz.

- Included component: `dist/output/vendor/image-format.js`
- Original copyright and permission notice: `dist/output/vendor/LICENSE`
- Source and generated hashes: `dist/output/vendor/provenance.json`
- Modification: original modules are enclosed unchanged in static CommonJS factories with a private ESM predicate. No custom file-format parser is added. No registration API or external module lookup is exposed.

The classifier checks the declared PNG/JPEG/WebP watermark MIME against recognized prefix signatures; browser decode and natural-size validation remain mandatory. Signature classification does not prove complete file validity or absence of every possible polyglot.
