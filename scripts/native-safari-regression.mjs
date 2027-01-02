import {execFile, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {lstat, readFile, readdir, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import caseManifest from './native-safari-cases.json' with {type: 'json'};

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const driver = '/usr/bin/safaridriver';
const host = '127.0.0.1';
const reportLimit = 128 * 1024;
export const fixtures = [
  {name: 'capture-gaps-regression', timeoutMs: 180_000},
  {name: 'css-boundary-regression', timeoutMs: 60_000, marker: 'cssBoundaryRegression'},
  {name: 'exclusion-regression', timeoutMs: 60_000, marker: 'exclusionRegression'},
].map(fixture => ({...fixture, caseNames: caseManifest[fixture.name]}));
const smokePath = '/safari-ci-smoke';
const csp = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' blob:; " +
  "img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' data: blob:; " +
  "frame-src 'self' blob:; base-uri 'none'; form-action 'none'";

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Diagnostic-only canvas probe. It runs only with --canvas-diagnostics in its own job,
// runner, and WebDriver session, and never runs with the fixture gate. Both routes serve
// the same synthetic page; only the Content-Security-Policy response header differs.
export const probeRoutes = {csp: '/safari-ci-canvas-probe', noCsp: '/safari-ci-canvas-probe-no-csp'};
const probeRuns = Object.entries(probeRoutes);
const probePage = '<!doctype html><title>Safari CI canvas probe</title><p id="probe">canvas-probe</p>';
const probeBlobTimeoutMs = 1_500;
export const canvasProbeScript = `const [path, blobTimeoutMs, done] = arguments;
const errorOf = error => ({name: String(error?.name ?? 'Error').slice(0, 64),
  code: Number.isInteger(error?.code) ? error.code : null});
const probe = async options => {
  const result = {context: 'unavailable', error: null, read: null, encode: null, blob: null};
  let canvas;
  try {
    canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const context = options ? canvas.getContext('2d', options) : canvas.getContext('2d');
    if (!context) return result;
    result.context = 'available';
    context.fillStyle = 'rgb(0, 255, 0)';
    context.fillRect(0, 0, 8, 8);
    try {
      const {data} = context.getImageData(0, 0, 8, 8);
      let matching = 0;
      for (let index = 0; index + 3 < data.length; index += 4) {
        if (data[index] === 0 && data[index + 1] === 255 && data[index + 2] === 0 &&
          data[index + 3] === 255) matching++;
      }
      result.read = {error: null, length: data.length, first: Array.from(data.slice(0, 4)), matching};
    } catch (error) {
      result.read = {error: errorOf(error)};
    }
  } catch (error) {
    result.error = errorOf(error);
    return result;
  }
  try {
    const url = canvas.toDataURL('image/png');
    const comma = typeof url === 'string' ? url.indexOf(',') : -1;
    result.encode = {error: null, prefix: comma >= 0 && comma < 48 ? url.slice(0, comma + 1) : 'unrecognized',
      length: typeof url === 'string' ? url.length : 0};
  } catch (error) {
    result.encode = {error: errorOf(error)};
  }
  result.blob = await new Promise(resolve => {
    const timer = setTimeout(() => resolve({status: 'timeout'}), blobTimeoutMs);
    const finish = value => {
      clearTimeout(timer);
      resolve(value);
    };
    try {
      canvas.toBlob(blob => finish(blob
        ? {status: 'blob', type: String(blob.type).slice(0, 64), size: blob.size}
        : {status: 'null'}), 'image/png');
    } catch (error) {
      finish({status: 'error', error: errorOf(error)});
    }
  });
  return result;
};
(async () => {
  if (document.getElementById('probe')?.textContent !== 'canvas-probe' || location.pathname !== path) {
    return {page: false};
  }
  return {page: true, variants: {
    default: await probe(null),
    willReadFrequently: await probe({willReadFrequently: true}),
  }};
})().then(done, error => done({page: true, scriptError: errorOf(error)}));`;
const canvasProbeSha256 = createHash('sha256').update(probePage).update('\n').update(canvasProbeScript).digest('hex');

class ProbeSchemaError extends Error {}
const expect = (condition, reason) => {
  if (!condition) throw new ProbeSchemaError(reason);
};
const hasKeys = (value, keys) => isRecord(value) &&
  Object.keys(value).sort().join() === [...keys].sort().join();
const isIntIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const maxEncodedLength = 2 ** 31;

function probeError(value) {
  expect(hasKeys(value, ['name', 'code']) && typeof value.name === 'string' &&
    (value.code === null || isIntIn(value.code, 0, 255)), 'invalid-error');
  // Keep only a DOMException-style name; messages and stacks are never recorded.
  return {name: /^[A-Za-z]{1,40}$/.test(value.name) ? value.name : 'unclassified', code: value.code};
}

function probeStep(value, fields) {
  if (value === null) return null;
  if (hasKeys(value, ['error'])) {
    expect(value.error !== null, 'invalid-step');
    return {error: probeError(value.error)};
  }
  expect(hasKeys(value, ['error', ...Object.keys(fields)]) && value.error === null, 'invalid-step');
  return {error: null, ...Object.fromEntries(Object.entries(fields).map(([key, read]) => [key, read(value[key])]))};
}

const readFields = {
  length: value => (expect(isIntIn(value, 0, 4096), 'invalid-read'), value),
  first: value => (expect(Array.isArray(value) && value.length <= 4 &&
    value.every(channel => isIntIn(channel, 0, 255)), 'invalid-read'), [...value]),
  matching: value => (expect(isIntIn(value, 0, 64), 'invalid-read'), value),
};
const encodeFields = {
  // A data URL prefix up to and including the comma; encoded bytes are rejected.
  prefix: value => (expect(value === 'unrecognized' || (typeof value === 'string' && value.length <= 48 &&
    /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+)?(;base64)?,$/.test(value)), 'invalid-encode'), value),
  length: value => (expect(isIntIn(value, 0, maxEncodedLength), 'invalid-encode'), value),
};

function probeBlob(value) {
  if (value === null) return null;
  expect(isRecord(value), 'invalid-blob');
  if (value.status === 'null' || value.status === 'timeout') {
    expect(hasKeys(value, ['status']), 'invalid-blob');
    return {status: value.status};
  }
  if (value.status === 'error') {
    expect(hasKeys(value, ['status', 'error']), 'invalid-blob');
    return {status: 'error', error: probeError(value.error)};
  }
  expect(value.status === 'blob' && hasKeys(value, ['status', 'type', 'size']) &&
    typeof value.type === 'string' && value.type.length <= 64 && /^([a-z0-9.+-]+\/[a-z0-9.+-]+)?$/.test(value.type) &&
    isIntIn(value.size, 0, maxEncodedLength), 'invalid-blob');
  return {status: 'blob', type: value.type, size: value.size};
}

function probeVariant(value) {
  expect(hasKeys(value, ['context', 'error', 'read', 'encode', 'blob']) &&
    ['available', 'unavailable'].includes(value.context), 'invalid-variant');
  return {
    context: value.context,
    error: value.error === null ? null : probeError(value.error),
    read: probeStep(value.read, readFields),
    encode: probeStep(value.encode, encodeFields),
    blob: probeBlob(value.blob),
  };
}

// Rebuilds the browser result from a fixed schema so the artifact stays bounded.
export function validateCanvasProbe(value) {
  try {
    expect(isRecord(value) && typeof value.page === 'boolean', 'invalid-probe-shape');
    if (!value.page) {
      expect(hasKeys(value, ['page']), 'invalid-probe-shape');
      return {outcome: 'page-mismatch'};
    }
    if ('scriptError' in value) {
      expect(hasKeys(value, ['page', 'scriptError']), 'invalid-probe-shape');
      return {outcome: 'script-error', error: probeError(value.scriptError)};
    }
    const names = ['default', 'willReadFrequently'];
    expect(hasKeys(value, ['page', 'variants']) && hasKeys(value.variants, names), 'invalid-probe-shape');
    return {outcome: 'observed', variants: Object.fromEntries(names.map(name => [name, probeVariant(value.variants[name])]))};
  } catch (error) {
    return {outcome: 'invalid-probe', reason: error instanceof ProbeSchemaError ? error.message : 'invalid-probe-shape'};
  }
}

const readState = variant => variant.error?.name ??
  (variant.context !== 'available' ? 'no-context' : !variant.read ? 'not-read' : variant.read.error?.name ??
    (variant.read.length === 256 && variant.read.matching === 64 ? 'green' : 'mismatch'));

export function summarizeCanvasProbe(result) {
  if (result.outcome !== 'observed') return result.outcome;
  const {default: base, willReadFrequently: frequent} = result.variants;
  const blob = variant => variant.blob?.status === 'error' ? variant.blob.error.name : variant.blob?.status ?? 'none';
  const png = variant => variant.encode?.error?.name ?? variant.encode?.length ?? 'none';
  return `read=${readState(base)}/${readState(frequent)} dataURL=${png(base)}/${png(frequent)} ` +
    `blob=${blob(base)}/${blob(frequent)}`;
}

export function responseHeaders(entry) {
  return {
    'Content-Type': entry.mime,
    ...(entry.csp === false ? {} : {'Content-Security-Policy': csp}),
    'X-Content-Type-Options': 'nosniff',
    'X-DNS-Prefetch-Control': 'off',
    'Cache-Control': 'no-store',
  };
}

export function validateResult({text, marker}, fixture) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > reportLimit) {
    return {outcome: 'invalid-report', reason: 'invalid-result-size'};
  }
  if (!text.trim() || text.trim() === 'Running') return {outcome: 'pending'};
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    return {outcome: 'invalid-report', reason: 'invalid-json'};
  }
  if (!isRecord(report)) return {outcome: 'invalid-report', reason: 'invalid-report-shape'};

  const pass = fixture.marker ? 'pass' : 'passed';
  const {status} = report;
  if ([undefined, 'running', 'pending'].includes(status)) return {outcome: 'pending'};
  if (status !== pass && status !== 'failed') return {outcome: 'invalid-report', reason: 'unknown-status'};
  if (fixture.marker && !marker) return {outcome: 'pending'};
  if (fixture.marker && marker !== status) return {outcome: 'invalid-report', reason: 'marker-mismatch'};

  const cases = fixture.marker ? report.results : Object.entries(report)
    .filter(([name]) => name !== 'status')
    .map(([name, status]) => ({name, status}));
  const isFailed = value => value === 'failed' ||
    (!fixture.marker && typeof value === 'string' && value.startsWith('failed '));
  if (!Array.isArray(cases) || !cases.every(row => isRecord(row) &&
    typeof row.name === 'string' && row.name.trim() && (row.status === pass || isFailed(row.status)))) {
    return {outcome: 'invalid-report', reason: 'invalid-case'};
  }
  const observed = new Set(cases.map(row => row.name));
  const expected = new Set(fixture.caseNames);
  if (!expected.size || expected.size !== fixture.caseNames.length ||
      observed.size !== cases.length || observed.size !== expected.size ||
      !cases.every(({name}) => expected.has(name))) {
    return {outcome: 'invalid-report', reason: 'case-inventory-mismatch', report};
  }
  if (!fixture.marker) {
    // JSON.parse keeps only the last value of a repeated key. Count keys in
    // the original object after validating the flat schema of string statuses.
    const keys = Array.from(text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/gs)).filter(([, colon]) => colon);
    if (keys.length !== cases.length + 1) {
      return {outcome: 'invalid-report', reason: 'duplicate-report-key', report};
    }
  }
  const assertionFailed = cases.some(row => isFailed(row.status));
  if (assertionFailed !== (status === 'failed')) {
    return {outcome: 'invalid-report', reason: 'aggregate-mismatch', report};
  }
  return {outcome: assertionFailed ? 'product-failure' : 'passed', report};
}

export function selectMode(argv) {
  if (argv.length === 0) return 'regression';
  if (argv.length === 1 && argv[0] === '--canvas-diagnostics') return 'canvas-diagnostics';
  if (argv.length === 1 && argv[0] === '--intel-regression') return 'intel-regression';
  throw new Error('Unknown arguments');
}

// The regression routes match the prior gate; probe routes exist only in diagnostic mode.
export function baseRoutes(mode) {
  const routes = new Map([[smokePath, {
    mime: 'text/html; charset=utf-8',
    body: '<!doctype html><title>Safari CI smoke</title><p id="smoke">native-safari</p>',
  }]]);
  if (mode === 'canvas-diagnostics') {
    routes.set(probeRoutes.csp, {mime: 'text/html; charset=utf-8', body: probePage});
    routes.set(probeRoutes.noCsp, {mime: 'text/html; charset=utf-8', body: probePage, csp: false});
  }
  return routes;
}

const serve = routes => createServer((request, response) => {
  const entry = request.method === 'GET' && routes.get(request.url);
  if (!entry) return response.writeHead(404).end();
  response.writeHead(200, responseHeaders(entry)).end(entry.body);
});

async function serveInputs(evidence, mode) {
  const routes = baseRoutes(mode);
  if (mode === 'canvas-diagnostics') return serve(routes);
  async function add(route, path, hashes) {
    const filename = join(root, path);
    if (!(await lstat(filename)).isFile()) throw new Error('Expected regular input file');
    const body = await readFile(filename);
    hashes[path] = createHash('sha256').update(body).digest('hex');
    routes.set(route, {body, mime: path.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8'});
  }
  for (const fixture of fixtures) {
    for (const extension of ['html', 'mjs']) {
      const name = `${fixture.name}.${extension}`;
      const route = fixture.marker ? `/${name}` : `/test/browser/${name}`;
      await add(route, `test/browser/${name}`, evidence.fixtureSha256);
    }
  }
  await add('/font-fixture.mjs', 'test/browser/font-fixture.mjs', evidence.fixtureSha256);

  // The JS build is loaded as native modules, including the lazy engine import.
  // Register only its emitted runtime files. Request paths never reach the filesystem.
  async function addRuntime(directory) {
    for (const entry of await readdir(join(root, directory), {withFileTypes: true})) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) await addRuntime(path);
      else if (entry.isFile() && /\.(m?js)$/.test(entry.name)) await add(`/${path}`, path, evidence.distSha256);
    }
  }
  if (!(await lstat(join(root, 'dist'))).isDirectory()) throw new Error('Expected build output directory');
  await addRuntime('dist');
  if (!routes.has('/dist/index.js')) throw new Error('Missing runtime entry');

  return serve(routes);
}

async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}

const webDriverErrorCodes = new Set([
  'session not created', 'invalid session id', 'invalid argument', 'unknown error',
  'unknown command', 'unsupported operation', 'no such window', 'timeout',
  'script timeout', 'javascript error', 'unexpected alert open',
]);

export class WebDriverError extends Error {
  constructor(code) {
    super(webDriverErrorCodes.has(code) ? code : 'unclassified WebDriver response');
  }
}

async function webdriver(port, path, {method = 'GET', data, timeout = 5_000, signal} = {}) {
  const deadline = AbortSignal.timeout(timeout);
  const response = await fetch(`http://${host}:${port}${path}`, {
    method, redirect: 'error',
    headers: data === undefined ? {} : {'Content-Type': 'application/json'},
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  });
  const value = (await response.json())?.value;
  if (!response.ok || value === undefined || value?.error) throw new WebDriverError(value?.error);
  return value;
}

async function waitForDriver(port, child, signal) {
  const stop = performance.now() + 15_000;
  while (performance.now() < stop) {
    signal.throwIfAborted();
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) break;
    const status = await webdriver(port, '/status', {timeout: 1_000, signal}).catch(() => null);
    if (status?.ready === true) return;
    await delay(250, undefined, {signal});
  }
  throw new Error('WebDriver startup timed out');
}

const viewportScript = 'return {width: innerWidth, height: innerHeight, dpr: devicePixelRatio};';
const hasViewport = viewport => ['width', 'height', 'dpr'].every(key =>
  Number.isFinite(viewport?.[key]) && viewport[key] > 0);

async function checkFixture(fixture, origin, command, signal) {
  const prefix = fixture.marker ? '/' : '/test/browser/';
  await command('/url', {url: `${origin}${prefix}${fixture.name}.html`}, 25_000);
  const viewport = await command('/execute/sync', {script: viewportScript, args: []});
  if (!hasViewport(viewport)) throw new Error('Invalid fixture viewport');

  const stop = performance.now() + fixture.timeoutMs;
  while (performance.now() < stop) {
    const timeout = Math.min(5_000, Math.max(1, Math.ceil(stop - performance.now())));
    let observation;
    try {
      observation = await command('/execute/sync', {
        script: `const [key, limit] = arguments;
          const text = document.querySelector('#results')?.textContent ?? '';
          return {text: text.slice(0, limit + 1), marker: key ? document.body?.dataset[key] ?? null : null};`,
        args: [fixture.marker ?? null, reportLimit],
      }, timeout);
    } catch (error) {
      if (error.name === 'TimeoutError' && performance.now() >= stop) break;
      throw error;
    }
    const result = validateResult(observation, fixture);
    if (result.outcome !== 'pending') return {...result, viewport};
    await delay(250, undefined, {signal});
  }
  return {outcome: 'fixture-timeout', viewport};
}

const errorClassOf = error => error instanceof WebDriverError ? error.message :
  ['TimeoutError', 'AbortError', 'SyntaxError', 'TypeError'].includes(error?.name) ? error.name : 'Error';

async function runCanvasProbe(origin, path, command, signal) {
  try {
    await command('/url', {url: origin + path}, 25_000);
    const value = await command('/execute/async', {script: canvasProbeScript, args: [path, probeBlobTimeoutMs]}, 10_000);
    return validateCanvasProbe(value);
  } catch (error) {
    if (signal.aborted) throw error;
    return {outcome: 'probe-error', errorClass: errorClassOf(error)};
  }
}

// Diagnostic-only runner allowlist. The Native Safari gate still accepts only macos-26 arm64.
// Each label must match the hosted runner's reported architecture and macOS major version.
export const diagnosticRunners = Object.freeze({
  'macos-26': Object.freeze({runnerArch: 'ARM64', arch: 'arm64', osMajor: 26}),
  'macos-15-intel': Object.freeze({runnerArch: 'X64', arch: 'x64', osMajor: 15}),
  'xcode-27': Object.freeze({runnerArch: 'ARM64', arch: 'arm64', osMajor: 27}),
});
export const diagnosticRunnerEnv = 'NATIVE_SAFARI_DIAGNOSTIC_RUNNER';

// Intel qualification runs the gate's fixture stage on one static hosted label. It reads
// no label from the environment, and its result never replaces the macos-26 gate.
export const intelRegressionRunner = Object.freeze({label: 'macos-15-intel', runnerArch: 'X64', arch: 'x64', osMajor: 15});

// Returns the expected runner for a mode, or throws before any browser work starts.
export function checkRunner(mode, env, platform = process.platform, arch = process.arch) {
  const {GITHUB_ACTIONS, RUNNER_ENVIRONMENT, RUNNER_OS, RUNNER_ARCH, RUNNER_TEMP} = env;
  const hosted = GITHUB_ACTIONS === 'true' && RUNNER_ENVIRONMENT === 'github-hosted' &&
    RUNNER_OS === 'macOS' && Boolean(RUNNER_TEMP) && platform === 'darwin';
  if (mode === 'intel-regression') {
    const {label, runnerArch, arch: nodeArch, osMajor} = intelRegressionRunner;
    if (!hosted || RUNNER_ARCH !== runnerArch || arch !== nodeArch) {
      throw new Error('GitHub-hosted macOS 15 x64 is required');
    }
    return {label, osMajor};
  }
  if (mode !== 'canvas-diagnostics') {
    if (!hosted || RUNNER_ARCH !== 'ARM64' || arch !== 'arm64') {
      throw new Error('GitHub-hosted macOS arm64 is required');
    }
    return {label: 'macos-26', osMajor: 26};
  }
  const label = env[diagnosticRunnerEnv];
  const spec = typeof label === 'string' && Object.hasOwn(diagnosticRunners, label) ? diagnosticRunners[label] : null;
  if (!spec) throw new Error('Unknown diagnostic runner label');
  if (!hosted || RUNNER_ARCH !== spec.runnerArch || arch !== spec.arch) {
    throw new Error('Diagnostic runner does not match its label');
  }
  return {label, osMajor: spec.osMajor};
}

export function matchesOsMajor(osVersion, osMajor) {
  // Same prefix rule as the prior /^26\./ gate check, parameterized by major version.
  const match = typeof osVersion === 'string' && /^([1-9]\d*)\./.exec(osVersion);
  return Boolean(match) && Number(match[1]) === osMajor;
}

export function createEvidence(mode, runner = 'macos-26') {
  if (mode === 'canvas-diagnostics') {
    return {
      schema: 1, kind: 'canvas-diagnostics', informational: true, runner, architecture: process.arch,
      // The fixture gate runs on a different runner and session; results are not a same-session comparison.
      comparison: 'separate-runner-and-session', sourceSha256: canvasProbeSha256,
      runs: Object.fromEntries(probeRuns.map(([name]) => [name, {outcome: 'not-run'}])),
    };
  }
  if (mode === 'intel-regression') {
    return {
      schema: 1, kind: 'intel-regression', qualification: 'baseline', runner: intelRegressionRunner.label,
      architecture: process.arch, fixtureSha256: {}, distSha256: {},
      fixtures: Object.fromEntries(fixtures.map(({name}) => [name, {outcome: 'not-run'}])),
    };
  }
  return {
    schema: 1, runner: 'macos-26', architecture: process.arch,
    fixtureSha256: {}, distSha256: {},
    fixtures: Object.fromEntries(fixtures.map(({name}) => [name, {outcome: 'not-run'}])),
  };
}

// Each mode runs only its own browser stage after the shared session and smoke check.
export const stages = {
  async regression(evidence, origin, command, signal) {
    for (const fixture of fixtures) {
      evidence.fixtures[fixture.name] = {outcome: 'webdriver-error'};
      evidence.fixtures[fixture.name] = await checkFixture(fixture, origin, command, signal);
    }
    evidence.outcome = Object.values(evidence.fixtures).every(result => result.outcome === 'passed')
      ? 'passed' : 'fixture-failure';
  },
  async 'intel-regression'(evidence, origin, command, signal) {
    await stages.regression(evidence, origin, command, signal);
  },
  async 'canvas-diagnostics'(evidence, origin, command, signal) {
    for (const [name, path] of probeRuns) evidence.runs[name] = await runCanvasProbe(origin, path, command, signal);
    evidence.outcome = 'completed';
  },
};
const stageNames = {regression: 'fixture', 'intel-regression': 'fixture', 'canvas-diagnostics': 'canvas-probe'};
export const artifactNames = {
  regression: 'native-safari-regression.json', 'canvas-diagnostics': 'native-safari-canvas-diagnostics.json',
  'intel-regression': 'native-safari-intel-regression.json',
};

async function stopDriver(child, exited) {
  if (!child) return;
  child.kill('SIGTERM');
  await Promise.race([exited, delay(2_000, undefined, {ref: false})]);
  if (child.exitCode === null && child.signalCode === null && child.pid) {
    child.kill('SIGKILL');
    await Promise.race([exited, delay(2_000, undefined, {ref: false})]);
    if (child.exitCode === null && child.signalCode === null) throw new Error('Driver did not exit');
  }
}

async function main(mode) {
  const {RUNNER_TEMP, GITHUB_SHA} = process.env;
  const runner = checkRunner(mode, process.env);
  const evidence = createEvidence(mode, runner.label);
  const abort = new AbortController();
  const cancel = () => abort.abort();
  process.once('SIGTERM', cancel);
  process.once('SIGINT', cancel);

  const get = async (file, args) => (await run(file, args, {
    cwd: root, timeout: 10_000, maxBuffer: 4096, signal: abort.signal,
  })).stdout.trim();
  let stage = 'runner';
  let server, port, child, exited, session;
  try {
    evidence.osVersion = await get('/usr/bin/sw_vers', ['-productVersion']);
    evidence.osBuild = await get('/usr/bin/sw_vers', ['-buildVersion']);
    evidence.gitSha = await get('/usr/bin/git', ['rev-parse', 'HEAD']);
    if (!matchesOsMajor(evidence.osVersion, runner.osMajor) || !/^[a-f0-9]{40}$/.test(evidence.gitSha) ||
        evidence.gitSha !== GITHUB_SHA) throw new Error('Unexpected runner OS or checkout');

    stage = 'inputs';
    server = await serveInputs(evidence, mode);
    const origin = `http://${host}:${await listen(server)}`;
    stage = 'driver-start';
    const reservation = createServer();
    port = await listen(reservation);
    await new Promise(resolve => reservation.close(resolve));
    abort.signal.throwIfAborted();
    child = spawn(driver, ['--port', String(port)], {stdio: 'ignore'});
    exited = new Promise(resolve => {
      child.once('error', resolve);
      child.once('exit', resolve);
    });
    await waitForDriver(port, child, abort.signal);
    stage = 'session';
    const created = await webdriver(port, '/session', {
      method: 'POST', data: {capabilities: {alwaysMatch: {browserName: 'safari'}}},
      timeout: 45_000, signal: abort.signal,
    });
    if (typeof created?.sessionId !== 'string' || !created.sessionId) throw new Error('Missing session');
    session = `/session/${encodeURIComponent(created.sessionId)}`;
    const {browserName, browserVersion} = created.capabilities ?? {};
    if (browserName?.toLowerCase() !== 'safari' || typeof browserVersion !== 'string' ||
        !/^\d+(\.\d+)*$/.test(browserVersion)) throw new Error('Unexpected browser capabilities');
    evidence.safariVersion = browserVersion;

    const command = (path, data, timeout) => webdriver(port, session + path, {
      method: 'POST', data, timeout, signal: abort.signal,
    });
    stage = 'smoke';
    await command('/timeouts', {pageLoad: 20_000, script: 5_000});
    await command('/url', {url: origin + smokePath}, 25_000);
    const smoke = await command('/execute/sync', {
      script: `return {text: document.getElementById('smoke')?.textContent, origin: location.origin,
        viewport: {width: innerWidth, height: innerHeight, dpr: devicePixelRatio}};`, args: [],
    });
    if (smoke?.text !== 'native-safari' || smoke.origin !== origin || !hasViewport(smoke.viewport)) {
      throw new Error('Smoke document mismatch');
    }
    evidence.smoke = {outcome: 'passed', viewport: smoke.viewport};

    stage = stageNames[mode];
    await stages[mode](evidence, origin, command, abort.signal);
  } catch (error) {
    evidence.outcome = abort.signal.aborted ? 'cancelled' :
      `${stage}-${error.name === 'TimeoutError' ? 'timeout' : 'error'}`;
    evidence.failure = {stage, errorClass: errorClassOf(error)};
  } finally {
    evidence.cleanup = 'passed';
    try {
      if (session) await webdriver(port, session, {method: 'DELETE'});
    } catch {
      evidence.cleanup = 'failed';
    }
    try {
      await stopDriver(child, exited);
    } catch {
      evidence.cleanup = 'failed';
    }
    if (server?.listening) {
      await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
    process.removeListener('SIGTERM', cancel);
    process.removeListener('SIGINT', cancel);
  }
  await writeFile(join(RUNNER_TEMP, artifactNames[mode]), JSON.stringify(evidence) + '\n', {flag: 'wx'});
  if (mode === 'canvas-diagnostics') {
    const probeSummary = Object.entries(evidence.runs)
      .map(([name, result]) => `${name}:${summarizeCanvasProbe(result)}`).join(' ');
    console.log(`Native Safari canvas diagnostics (informational, separate session) ${evidence.outcome} ` +
      `runner=${evidence.runner} arch=${evidence.architecture} macOS=${evidence.osVersion ?? 'unknown'} ` +
      `build=${evidence.osBuild ?? 'unknown'} safari=${evidence.safariVersion ?? 'unknown'} ` +
      `cleanup=${evidence.cleanup} ${probeSummary}`);
    // Probe observations never fail this job; only setup, session, or cleanup failures do.
    if (evidence.outcome !== 'completed' || evidence.cleanup !== 'passed') process.exitCode = 1;
    return;
  }
  const summary = Object.entries(evidence.fixtures).map(([name, result]) => `${name}=${result.outcome}`).join(' ');
  if (mode === 'intel-regression') {
    console.log(`Native Safari Intel regression (baseline qualification) ${evidence.outcome} ` +
      `runner=${evidence.runner} arch=${evidence.architecture} macOS=${evidence.osVersion ?? 'unknown'} ` +
      `build=${evidence.osBuild ?? 'unknown'} safari=${evidence.safariVersion ?? 'unknown'} ` +
      `cleanup=${evidence.cleanup} ${summary}`);
  } else {
    console.log(`Native Safari CI ${evidence.outcome} cleanup=${evidence.cleanup} ${summary}`);
  }
  if (evidence.outcome !== 'passed' || evidence.cleanup !== 'passed') process.exitCode = 1;
}

if (import.meta.main) {
  Promise.resolve().then(() => main(selectMode(process.argv.slice(2)))).catch(() => {
    console.error('Native Safari CI setup or evidence write failed');
    process.exitCode = 1;
  });
}
