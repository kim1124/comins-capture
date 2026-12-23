# Verification History

Test records moved from the package README on 2026-12-23 with links and
headings adjusted. Limits that still apply stay in the README. Each section
describes its dated revision before publication, not the current version. See
[current support](../user/08-browser-support.md).

## 0.0.1

Historical scope and evidence follow. The runtime results and pending steps in
this section describe 0.0.1 before its 2026-10-16 publication. Version 0.0.2
keeps the same scope and API.

The initial release focuses on static HTML, single output, scale, custom sizes
and ISO/JIS paper. Unfinished crop, tile and partial paths have been removed.
Actual Chrome 155.0.8059.80 (headless, macOS/DPR2) passed 15 single-output/lifecycle/error
and 15 resource/SVG checks on the reviewed runtime. Six engine regressions also
passed, including zero implicit icon-font requests and large/downscaled images.
The 64-node statement's capture-to-PNG measured p50 42.2 ms and p95 47.3 ms across 10 samples; 30
sequential captures had zero failures. Paper dimensions passed 24 ISO/JIS and
orientation cases, with JIS values corroborated from public supplier/manufacturer
tables. JISC login is not required for this dimension check.

Publication, remote CI and release closure remain separate steps. The exact
artifact and source identity are recorded in the checkout's release worklog.
See [browser evidence and limits](../user/08-browser-support.md).

## 0.0.2

The following October 21–23 results and pending conditions are historical and
describe 0.0.2 before its publication.

The October 23 bounded SVG fix passed final type/build, 66 unit and 6 consumer
tests, licenses/docs, 46 distinct research tests and 27 Chrome/WebKit suites.
One research server test required a permitted-environment retry after listen
EPERM. Native Safari remains untested because fresh SafariDriver session creation
reported remote automation disabled. This does not establish general SVG fidelity
or whole-SVG external-enlargement quality.


Chrome technical quality is conditionally accepted for the recorded static
scope. On 2026-10-21 the unpublished 0.0.2 candidate passed type/build, 59 unit
and 6 consumer tests, licenses/docs and 46 research tests. Installed Chrome
155.0.8059.85 at DPR 1 and 2, and WebKit 26.5 at DPR 2, each passed seven bounded
suites: engine, cold images, resources, output/lifecycle, automatic visual,
15-case paper clipping and raster downscale (19/17/19 case groups respectively).

The direct foreignObject/CSS-zoom raster path now fixes original layout into a
1× Canvas before shrinking. Recorded regressions preserve the normal-text label,
shadows and clipping together. The existing Chrome DPR2 path's seven PNGs and
21 unchanged-path SVG/raster comparisons are byte-identical in focused evidence.
Those byte comparisons belong to the October 21 revision. The October 23 change
adds a bounded native-text SVG correction; normal-flow and complex text remain
outside that correction. See [current support](../guide/support.md).

Historical native Safari 27.0.1 at DPR2 passed 49 automated case groups on the
previous renderer but still showed the A4 text-wrap defect. The new raster
revision has not run in native Safari: CUA surface contention and disabled
SafariDriver remote automation blocked it. Current Chrome UI source/output
comparison and human review are also unperformed. Earlier Safari results do not
establish support for this revision. Final package creation, remote CI and
publication remain pending. Edge, Firefox and physical mobile devices are
unverified for this runtime. WebKit tests do not establish native Safari support.
