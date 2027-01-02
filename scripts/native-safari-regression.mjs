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

async function serveInputs(evidence) {
  const routes = new Map([[smokePath, {
    mime: 'text/html; charset=utf-8',
    body: '<!doctype html><title>Safari CI smoke</title><p id="smoke">native-safari</p>',
  }]]);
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

  return createServer((request, response) => {
    const entry = request.method === 'GET' && routes.get(request.url);
    if (!entry) return response.writeHead(404).end();
    response.writeHead(200, {
      'Content-Type': entry.mime,
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
      'X-DNS-Prefetch-Control': 'off',
      'Cache-Control': 'no-store',
    }).end(entry.body);
  });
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

async function main() {
  const {GITHUB_ACTIONS, RUNNER_ENVIRONMENT, RUNNER_OS, RUNNER_ARCH, RUNNER_TEMP, GITHUB_SHA} = process.env;
  if (GITHUB_ACTIONS !== 'true' || RUNNER_ENVIRONMENT !== 'github-hosted' ||
      RUNNER_OS !== 'macOS' || RUNNER_ARCH !== 'ARM64' || !RUNNER_TEMP ||
      process.platform !== 'darwin' || process.arch !== 'arm64') {
    throw new Error('GitHub-hosted macOS arm64 is required');
  }
  const evidence = {
    schema: 1, runner: 'macos-26', architecture: process.arch,
    fixtureSha256: {}, distSha256: {},
    fixtures: Object.fromEntries(fixtures.map(({name}) => [name, {outcome: 'not-run'}])),
  };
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
    if (!/^26\./.test(evidence.osVersion) || !/^[a-f0-9]{40}$/.test(evidence.gitSha) ||
        evidence.gitSha !== GITHUB_SHA) throw new Error('Unexpected runner OS or checkout');

    stage = 'inputs';
    server = await serveInputs(evidence);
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

    stage = 'fixture';
    for (const fixture of fixtures) {
      evidence.fixtures[fixture.name] = {outcome: 'webdriver-error'};
      evidence.fixtures[fixture.name] = await checkFixture(fixture, origin, command, abort.signal);
    }
    evidence.outcome = Object.values(evidence.fixtures).every(result => result.outcome === 'passed')
      ? 'passed' : 'fixture-failure';
  } catch (error) {
    evidence.outcome = abort.signal.aborted ? 'cancelled' :
      `${stage}-${error.name === 'TimeoutError' ? 'timeout' : 'error'}`;
    const errorClass = error instanceof WebDriverError ? error.message :
      ['TimeoutError', 'AbortError', 'SyntaxError', 'TypeError'].includes(error.name) ? error.name : 'Error';
    evidence.failure = {stage, errorClass};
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
  await writeFile(join(RUNNER_TEMP, 'native-safari-regression.json'), JSON.stringify(evidence) + '\n', {flag: 'wx'});
  const summary = Object.entries(evidence.fixtures).map(([name, result]) => `${name}=${result.outcome}`).join(' ');
  console.log(`Native Safari CI ${evidence.outcome} cleanup=${evidence.cleanup} ${summary}`);
  if (evidence.outcome !== 'passed' || evidence.cleanup !== 'passed') process.exitCode = 1;
}

if (import.meta.main) {
  main().catch(() => {
    console.error('Native Safari CI setup or evidence write failed');
    process.exitCode = 1;
  });
}
