import assert from 'node:assert/strict';
import test from 'node:test';
import {
  baseRoutes, canvasProbeScript, createEvidence, probeRoutes, responseHeaders, selectMode, stages,
  summarizeCanvasProbe, validateCanvasProbe,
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
