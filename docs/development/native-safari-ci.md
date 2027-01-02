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
