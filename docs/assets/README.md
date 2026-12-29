# Capture preview provenance

`capture-statement.png` is a module-authored static statement fixture exported
as a 620×560 PNG, not a Playground screenshot or animation. It is licensed with
the module under MIT. It contains synthetic example data and no user content.

- Source: the published `comins-capture@0.0.3` npm package, exported with
  `toBlob({format:'png'})`.
- Fixture: the `.invoice` statement element of
  output/benchmarks/2026-10-15-0.0.1/index.html, unchanged.
- Runtime: Chrome 159.0.8154.113 (headless), macOS, DPR 2.
- SHA-256: 66e99e6b914f3436ee42c6f2bd61e965e288a17ce5e66eb0bab384c243268cc2.
- The 0.0.2 preview had SHA-256
  b375ddb08ae0d0a130b375c1b2dc492da1b34d49be865b9f99ec4df627573cec.
- The original preview (0.0.1 runtime, Chrome 154.0.8037.98, 2026-10-15) had
  SHA-256 e4e0876c4a370bf32227598a9dad2b557d744658ce3f57d4bc31d1b20e9fa895.

This demonstrates one authored static output. It does not establish native
Safari, general browser/CSS support, or exact full-image pixel equality. Use the
local benchmark fixture to regenerate; do not invent a product screenshot.
