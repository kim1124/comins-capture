# Native Safari CI

The **Native Safari** job in Verify runs on the GitHub-hosted `macos-26` arm64
runner. It checks the runner and checkout, starts the bundled SafariDriver
with the image's existing configuration, and reads a smoke document in a
native WebDriver session before running
Capture gaps, CSS boundary, and exclusion in the same session. Run only the
pure result validation tests on a local Mac.

The [GitHub runner-images maintainer report](https://github.com/actions/runner-images/issues/15262)
describes successful session creation on the preconfigured macOS 26 ARM image.
[Apple documents](https://developer.apple.com/documentation/webkit/testing-with-webdriver-in-safari)
`safaridriver --enable` as one-time setup and says upgrades may require `sudo`.
This job uses the preconfigured image and stops on a startup or smoke failure.
Hosted session, smoke, and fixture results for this job are pending its first
GitHub Actions run.

```sh
node --test test/browser/native-safari-regression.test.mjs
```

The loopback server serves the selected synthetic fixture files, their font
module, and executable build output. The response policy restricts fixture
assets to the loopback origin and the data and blob URLs used by the fixtures.
The driver requires the terminal fixture status, exact case names from
`scripts/native-safari-cases.json`, and agreement between the aggregate and
per-case results. The manifest inventories 110 Capture gaps, 19 CSS boundary,
and 13 exclusion cases, including parameterized cases. Review the complete
manifest and refresh the source-and-list digests in the unit test after a fixture
change.

The seven-day artifact contains one JSON file with the checkout SHA, Safari
and macOS versions, file hashes, measured viewport and DPR, and complete
reports emitted by the fixtures. Automation failures record `failure.stage`
and `failure.errorClass`, such as `session` and `session not created`. The error
class comes from a fixed list and excludes driver messages and stack traces.
Within a fixture, `fixture-timeout` indicates that polling ended
before completion, `invalid-report` indicates a result contract failure, and
`product-failure` indicates a completed report with assertion failures.
These results cover the listed synthetic fixtures on the recorded runner.

## Canvas diagnostics

The separate **Native Safari Canvas Diagnostics** job in Verify runs an
informational canvas probe on its own GitHub-hosted `macos-26` arm64 runner,
with its own SafariDriver and WebDriver session. It first runs the
diagnostic-only unit tests, which the Native Safari job does not run:

```sh
node --test test/browser/native-safari-canvas-diagnostics.test.mjs
```

It then runs
`node scripts/native-safari-regression.mjs --canvas-diagnostics`, which checks
the runner, checkout, and smoke document and then runs only the probe. It
never runs a fixture and needs no build. The Native Safari job runs without the
flag, never calls the probe, and keeps its fixture order and schema 1 artifact.
The diagnostic job uses `continue-on-error`, so its result never blocks or
passes the Native Safari gate. Its results come from a different machine and
session and are not a same-session comparison with the fixtures.

The probe runs on two loopback routes that serve the same synthetic page: one
with the fixture response policy and one with no `Content-Security-Policy`
header. Each run draws an 8×8 green fill with the default 2D context and with
`willReadFrequently: true`. It records the
`getImageData` length, first RGBA value, and matching pixel count, the
`toDataURL` prefix and length without encoded bytes, and the `toBlob` PNG
status, type of up to 64 characters, and size. `toBlob` stops after 1.5 seconds.

Errors keep only the DOMException `name` and `code`. Messages and stack traces
are excluded. Node rebuilds each result from a fixed schema. Unexpected
values become `invalid-probe`, and WebDriver failures become `probe-error`
with a fixed error class. The seven-day `native-safari-canvas-diagnostics`
artifact stores the results under `runs` with the probe source digest,
`comparison: "separate-runner-and-session"`, and the checkout SHA, Safari and
macOS versions. Probe results do not change the diagnostic job's exit code;
only runner, session, smoke, or cleanup failures do.
