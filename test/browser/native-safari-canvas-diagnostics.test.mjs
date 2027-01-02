import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {
  artifactNames, baseRoutes, canvasProbeScript, checkRunner, createEvidence, diagnosticRunnerEnv, diagnosticRunners,
  matchesOsMajor, probeRoutes, responseHeaders, selectMode, stages, summarizeCanvasProbe, validateCanvasProbe,
} from '../../scripts/native-safari-regression.mjs';

// Diagnostic-only tests. They run in the Native Safari Canvas Diagnostics job, never in the required gate.

// Runs the WebDriver async script body against a fake DOM without a browser.
const runProbe = (canvas, {path = probeRoutes.csp, pathname = path, text = 'canvas-probe', blobTimeoutMs = 20} = {}) =>
  new Promise(resolve => {
    const document = {
      createElement: name => (assert.equal(name, 'canvas'), canvas()),
      getElementById: id => id === 'probe' ? {textContent: text} : null,
    };
    new Function('document', 'location', `return function () {\n${canvasProbeScript}\n};`)(
      document, {pathname},
    )(path, blobTimeoutMs, resolve);
  });
const green = size => new Uint8ClampedArray(size * size * 4).map((_, index) => [0, 255, 0, 255][index % 4]);
const readableCanvas = () => ({
  width: 0, height: 0,
  getContext: () => ({fillRect() {}, getImageData: (x, y, width) => ({data: green(width)})}),
  toDataURL: () => `data:image/png;base64,${'A'.repeat(90)}`,
  toBlob: callback => setTimeout(() => callback({type: 'image/png', size: 68})),
});
const securityError = () => new DOMException('private detail', 'SecurityError');
const blockedCanvas = () => ({
  ...readableCanvas(),
  getContext: () => ({fillRect() {}, getImageData: () => { throw securityError(); }}),
  toDataURL: () => { throw securityError(); },
  toBlob() {},
});

test('canvas probe records a readable 8x8 green canvas without encoded bytes', async () => {
  const result = validateCanvasProbe(await runProbe(readableCanvas));
  assert.equal(result.outcome, 'observed');
  for (const variant of Object.values(result.variants)) {
    assert.deepEqual(variant, {
      context: 'available', error: null,
      read: {error: null, length: 256, first: [0, 255, 0, 255], matching: 64},
      encode: {error: null, prefix: 'data:image/png;base64,', length: 112},
      blob: {status: 'blob', type: 'image/png', size: 68},
    });
  }
  assert.ok(!JSON.stringify(result).includes('AAAA'));
  assert.equal(summarizeCanvasProbe(result), 'read=green/green dataURL=112/112 blob=blob/blob');
});

test('canvas probe keeps DOMException name and code only and bounds toBlob', async () => {
  const result = validateCanvasProbe(await runProbe(blockedCanvas));
  const error = {name: 'SecurityError', code: 18};
  assert.deepEqual(result.variants.default, {
    context: 'available', error: null, read: {error}, encode: {error}, blob: {status: 'timeout'},
  });
  assert.ok(!JSON.stringify(result).includes('private detail'));
  assert.equal(summarizeCanvasProbe(result),
    'read=SecurityError/SecurityError dataURL=SecurityError/SecurityError blob=timeout/timeout');
});

test('canvas probe reports a missing context and a page other than the probe route', async () => {
  const none = validateCanvasProbe(await runProbe(() => ({getContext: () => null})));
  assert.deepEqual(none.variants.willReadFrequently,
    {context: 'unavailable', error: null, read: null, encode: null, blob: null});
  assert.deepEqual(validateCanvasProbe(await runProbe(readableCanvas, {pathname: probeRoutes.noCsp})),
    {outcome: 'page-mismatch'});
  assert.deepEqual(validateCanvasProbe(await runProbe(readableCanvas, {text: 'other'})), {outcome: 'page-mismatch'});
});

test('canvas probe validation rejects unbounded or unexpected browser values', async () => {
  const valid = await runProbe(readableCanvas);
  const mutate = change => {
    const copy = structuredClone(valid);
    change(copy.variants.default);
    return validateCanvasProbe(copy).outcome;
  };
  assert.equal(validateCanvasProbe(null).outcome, 'invalid-probe');
  assert.equal(validateCanvasProbe({page: true}).outcome, 'invalid-probe');
  assert.equal(validateCanvasProbe({...valid, extra: 1}).outcome, 'invalid-probe');
  assert.equal(mutate(variant => { variant.encode.prefix = 'data:image/png;base64,iVBORw0KGgo'; }), 'invalid-probe');
  assert.equal(mutate(variant => { variant.read.first = [0, 256, 0, 255]; }), 'invalid-probe');
  assert.equal(mutate(variant => { variant.read.matching = 65; }), 'invalid-probe');
  assert.equal(mutate(variant => { variant.blob = {status: 'pending'}; }), 'invalid-probe');
  assert.equal(mutate(variant => { variant.read = {error: {name: 'SecurityError', code: 18, message: 'x'}}; }),
    'invalid-probe');
  assert.equal(mutate(variant => { variant.read = {error: null}; }), 'invalid-probe');
  const renamed = structuredClone(valid);
  renamed.variants.default.encode = {error: {name: 'Security Error: detail', code: null}};
  assert.deepEqual(validateCanvasProbe(renamed).variants.default.encode,
    {error: {name: 'unclassified', code: null}});
  assert.deepEqual(validateCanvasProbe({page: true, scriptError: {name: 'TypeError', code: null}}),
    {outcome: 'script-error', error: {name: 'TypeError', code: null}});
  assert.ok(JSON.stringify(validateCanvasProbe(valid)).length < 1024);
});

test('probe routes differ only by the response policy header', () => {
  const entry = {mime: 'text/html; charset=utf-8'};
  const withPolicy = responseHeaders(entry);
  const withoutPolicy = responseHeaders({...entry, csp: false});
  assert.match(withPolicy['Content-Security-Policy'], /^default-src 'none';/);
  assert.ok(!('Content-Security-Policy' in withoutPolicy));
  const {'Content-Security-Policy': _, ...rest} = withPolicy;
  assert.deepEqual(rest, withoutPolicy);
  assert.notEqual(probeRoutes.csp, probeRoutes.noCsp);
});

test('canvas probe validation caps the blob MIME type at 64 characters', async () => {
  const valid = await runProbe(readableCanvas);
  const withType = type => {
    const copy = structuredClone(valid);
    copy.variants.default.blob.type = type;
    return validateCanvasProbe(copy);
  };
  const type64 = `image/${'a'.repeat(58)}`;
  assert.equal(type64.length, 64);
  assert.equal(withType(type64).variants.default.blob.type, type64);
  assert.equal(withType(`${type64}a`).outcome, 'invalid-probe');
});

// A fake WebDriver command records every request made by the diagnostic stage.
const origin = 'http://127.0.0.1:1';
const fakeCommand = () => {
  const calls = [];
  const command = async (path, data) => {
    calls.push({path, url: data?.url, script: data?.script});
    if (path === '/execute/async') return {page: false};
    return null;
  };
  return {calls, command};
};

test('command-line mode defaults to the regression gate and accepts only the diagnostic flag', () => {
  assert.equal(selectMode([]), 'regression');
  assert.equal(selectMode(['--canvas-diagnostics']), 'canvas-diagnostics');
  assert.throws(() => selectMode(['--canvas']));
  assert.throws(() => selectMode(['--canvas-diagnostics', '--canvas-diagnostics']));
});

test('canvas diagnostic mode records a separate session and never runs a fixture', async () => {
  const evidence = createEvidence('canvas-diagnostics');
  assert.equal(evidence.comparison, 'separate-runner-and-session');
  assert.ok(!('fixtures' in evidence) && !('fixtureSha256' in evidence) && !('distSha256' in evidence));
  assert.deepEqual([...baseRoutes('canvas-diagnostics').keys()],
    ['/safari-ci-smoke', probeRoutes.csp, probeRoutes.noCsp]);
  const {calls, command} = fakeCommand();
  await stages['canvas-diagnostics'](evidence, origin, command, new AbortController().signal);
  assert.equal(evidence.outcome, 'completed');
  assert.deepEqual(calls.filter(({path}) => path === '/url').map(({url}) => url),
    [origin + probeRoutes.csp, origin + probeRoutes.noCsp]);
  assert.ok(calls.every(({path, script}) => path === '/url' || (path === '/execute/async' && script === canvasProbeScript)));
  assert.deepEqual(evidence.runs, {csp: {outcome: 'page-mismatch'}, noCsp: {outcome: 'page-mismatch'}});
});

// Runner guard: hosted macOS environment with a label-specific architecture.
const hostedEnv = (arch, label) => ({
  GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_OS: 'macOS', RUNNER_ARCH: arch,
  RUNNER_TEMP: '/tmp/runner', ...(label === undefined ? {} : {[diagnosticRunnerEnv]: label}),
});

test('diagnostic runner guard accepts only the allowlisted labels on matching hosted runners', () => {
  assert.deepEqual(Object.keys(diagnosticRunners), ['macos-26', 'macos-15-intel', 'xcode-27']);
  assert.ok(Object.isFrozen(diagnosticRunners));
  assert.deepEqual(checkRunner('canvas-diagnostics', hostedEnv('ARM64', 'macos-26'), 'darwin', 'arm64'),
    {label: 'macos-26', osMajor: 26});
  assert.deepEqual(checkRunner('canvas-diagnostics', hostedEnv('X64', 'macos-15-intel'), 'darwin', 'x64'),
    {label: 'macos-15-intel', osMajor: 15});
  assert.deepEqual(checkRunner('canvas-diagnostics', hostedEnv('ARM64', 'xcode-27'), 'darwin', 'arm64'),
    {label: 'xcode-27', osMajor: 27});
});

test('diagnostic runner guard rejects unknown labels, mismatched architecture, and non-hosted runners', () => {
  const rejects = (env, platform = 'darwin', arch = 'arm64') =>
    assert.throws(() => checkRunner('canvas-diagnostics', env, platform, arch));
  rejects(hostedEnv('ARM64'));
  for (const label of ['', 'macos-latest', 'macos-15', 'macos-15-xlarge', 'macos-26-large', 'self-hosted',
    'toString', '__proto__', 'MACOS-26']) rejects(hostedEnv('ARM64', label));
  rejects(hostedEnv('X64', 'macos-26'), 'darwin', 'x64');
  rejects(hostedEnv('ARM64', 'macos-15-intel'), 'darwin', 'arm64');
  rejects(hostedEnv('X64', 'macos-15-intel'), 'darwin', 'arm64');
  rejects(hostedEnv('X64', 'xcode-27'), 'darwin', 'x64');
  rejects(hostedEnv('ARM64', 'macos-26'), 'linux', 'arm64');
  rejects({...hostedEnv('ARM64', 'macos-26'), RUNNER_ENVIRONMENT: 'self-hosted'});
  rejects({...hostedEnv('ARM64', 'macos-26'), GITHUB_ACTIONS: undefined});
  rejects({...hostedEnv('ARM64', 'macos-26'), RUNNER_OS: 'Linux'});
  rejects({...hostedEnv('ARM64', 'macos-26'), RUNNER_TEMP: ''});
});

test('regression gate guard stays macos-26 arm64 only and ignores the diagnostic label', () => {
  assert.deepEqual(checkRunner('regression', hostedEnv('ARM64'), 'darwin', 'arm64'), {label: 'macos-26', osMajor: 26});
  assert.deepEqual(checkRunner('regression', hostedEnv('ARM64', 'xcode-27'), 'darwin', 'arm64'),
    {label: 'macos-26', osMajor: 26});
  assert.throws(() => checkRunner('regression', hostedEnv('X64', 'macos-15-intel'), 'darwin', 'x64'));
  assert.throws(() => checkRunner('regression', {...hostedEnv('ARM64'), RUNNER_ENVIRONMENT: 'self-hosted'},
    'darwin', 'arm64'));
});

test('actual macOS major version must match the runner label', () => {
  assert.ok(matchesOsMajor('26.7.3', 26));
  assert.ok(matchesOsMajor('15.8.3', 15));
  assert.ok(matchesOsMajor('27.0', 27));
  for (const [version, major] of [['15.8.3', 26], ['26.7.3', 27], ['260.1', 26], ['026.1', 26], ['26', 26],
    ['', 26], [undefined, 26]]) assert.ok(!matchesOsMajor(version, major), `${version} vs ${major}`);
});

test('diagnostic evidence and artifacts stay separated by mode and runner label', () => {
  assert.deepEqual(artifactNames, {
    regression: 'native-safari-regression.json', 'canvas-diagnostics': 'native-safari-canvas-diagnostics.json',
    'intel-regression': 'native-safari-intel-regression.json',
  });
  assert.equal(createEvidence('canvas-diagnostics').runner, 'macos-26');
  assert.equal(createEvidence('canvas-diagnostics', 'macos-15-intel').runner, 'macos-15-intel');
  assert.deepEqual(Object.keys(createEvidence('canvas-diagnostics', 'xcode-27')),
    Object.keys(createEvidence('canvas-diagnostics')));
  assert.equal(createEvidence('regression').runner, 'macos-26');

  // The workflow matrix lists exactly the allowlisted labels with distinct uploads
  // and keeps the prior macos-26 check and artifact names.
  const workflow = readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8');
  const start = workflow.indexOf('  native-safari-canvas-diagnostics:');
  const job = workflow.slice(start);
  const rows = [...job.matchAll(/- runner: (\S+)\n\s+name: (.+)\n\s+artifact: (\S+)/g)]
    .map(([, runner, name, artifact]) => ({runner, name, artifact}));
  assert.deepEqual(rows, [
    {runner: 'macos-26', name: 'Native Safari Canvas Diagnostics', artifact: 'native-safari-canvas-diagnostics'},
    {runner: 'macos-15-intel', name: 'Native Safari Canvas Diagnostics (macos-15-intel)',
      artifact: 'native-safari-canvas-diagnostics-macos-15-intel'},
    {runner: 'xcode-27', name: 'Native Safari Canvas Diagnostics (xcode-27)',
      artifact: 'native-safari-canvas-diagnostics-xcode-27'},
  ]);
  assert.deepEqual(rows.map(({runner}) => runner), Object.keys(diagnosticRunners));
  assert.match(job, /runs-on: \$\{\{ matrix\.runner \}\}/);
  assert.match(job, new RegExp(`${diagnosticRunnerEnv}: \\$\\{\\{ matrix\\.runner \\}\\}`));
  assert.match(job, /name: \$\{\{ matrix\.artifact \}\}/);
  assert.match(job, /continue-on-error: true/);
  assert.match(job, /--canvas-diagnostics\n/);
  assert.ok(!job.includes('npm run build'));
  // Bound the required gate at the next job-level line (key or comment) so prose
  // preceding the diagnostic job is not mistaken for gate settings.
  const gateStart = workflow.indexOf('  native-safari:');
  assert.ok(gateStart >= 0);
  const gateEnd = gateStart + 1 + workflow.slice(gateStart + 1).search(/\n {2}\S/);
  assert.ok(gateEnd > gateStart && gateEnd <= start);
  const gate = workflow.slice(gateStart, gateEnd);
  assert.match(gate, /runs-on: macos-26\n/);
  assert.ok(!gate.includes('matrix') && !gate.includes(diagnosticRunnerEnv));
});
