import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {
  artifactNames, baseRoutes, canvasProbeScript, checkRunner, createEvidence, diagnosticRunnerEnv, fixtures,
  intelRegressionRunner, matchesOsMajor, probeRoutes, selectMode, stages,
} from '../../scripts/native-safari-regression.mjs';

// Intel baseline qualification tests. They run only in the Native Safari Intel Regression job.

const hostedEnv = (arch, extra = {}) => ({
  GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_OS: 'macOS', RUNNER_ARCH: arch,
  RUNNER_TEMP: '/tmp/runner', ...extra,
});

test('command-line mode accepts only the exact Intel qualification flag', () => {
  assert.equal(selectMode([]), 'regression');
  assert.equal(selectMode(['--intel-regression']), 'intel-regression');
  for (const argv of [['--intel'], ['--intel-regression=1'], ['--INTEL-REGRESSION'],
    ['--intel-regression', '--intel-regression'], ['--intel-regression', '--canvas-diagnostics']]) {
    assert.throws(() => selectMode(argv), argv.join(' '));
  }
});

test('Intel guard accepts only a GitHub-hosted macOS x64 runner with a static label', () => {
  assert.ok(Object.isFrozen(intelRegressionRunner));
  assert.deepEqual(intelRegressionRunner, {label: 'macos-15-intel', runnerArch: 'X64', arch: 'x64', osMajor: 15});
  const expected = {label: 'macos-15-intel', osMajor: 15};
  assert.deepEqual(checkRunner('intel-regression', hostedEnv('X64'), 'darwin', 'x64'), expected);
  // No environment value selects or changes the Intel label.
  for (const label of ['macos-26', 'xcode-27', 'macos-15-intel', 'self-hosted']) {
    assert.deepEqual(checkRunner('intel-regression', hostedEnv('X64', {[diagnosticRunnerEnv]: label}), 'darwin', 'x64'),
      expected);
  }
});

test('Intel guard rejects ARM, mismatched architecture, and non-hosted runners', () => {
  const rejects = (env, platform = 'darwin', arch = 'x64') =>
    assert.throws(() => checkRunner('intel-regression', env, platform, arch), /macOS 15 x64 is required/);
  rejects(hostedEnv('ARM64'), 'darwin', 'arm64');
  rejects(hostedEnv('ARM64'));
  rejects(hostedEnv('X64'), 'darwin', 'arm64');
  rejects(hostedEnv('X64'), 'linux');
  rejects(hostedEnv('X64', {RUNNER_ENVIRONMENT: 'self-hosted'}));
  rejects(hostedEnv('X64', {GITHUB_ACTIONS: undefined}));
  rejects(hostedEnv('X64', {RUNNER_OS: 'Linux'}));
  rejects(hostedEnv('X64', {RUNNER_TEMP: ''}));
});

test('required gate guard is unchanged and still rejects the Intel runner', () => {
  assert.deepEqual(checkRunner('regression', hostedEnv('ARM64'), 'darwin', 'arm64'), {label: 'macos-26', osMajor: 26});
  assert.throws(() => checkRunner('regression', hostedEnv('X64'), 'darwin', 'x64'));
});

test('Intel qualification requires an actual macOS 15 version', () => {
  assert.ok(matchesOsMajor('15.8.3', intelRegressionRunner.osMajor));
  for (const version of ['26.7.3', '27.0.1', '14.7', '150.1', '15']) {
    assert.ok(!matchesOsMajor(version, intelRegressionRunner.osMajor), version);
  }
});

test('Intel evidence keeps the fixture schema under its own label and artifact', () => {
  const evidence = createEvidence('intel-regression');
  assert.deepEqual(Object.keys(evidence), ['schema', 'kind', 'qualification', 'runner', 'architecture',
    'fixtureSha256', 'distSha256', 'fixtures']);
  assert.equal(evidence.schema, 1);
  assert.equal(evidence.kind, 'intel-regression');
  assert.equal(evidence.qualification, 'baseline');
  assert.equal(evidence.runner, 'macos-15-intel');
  assert.deepEqual(evidence.fixtures, Object.fromEntries(fixtures.map(({name}) => [name, {outcome: 'not-run'}])));
  assert.deepEqual(Object.keys(createEvidence('regression')),
    ['schema', 'runner', 'architecture', 'fixtureSha256', 'distSha256', 'fixtures']);
  assert.equal(createEvidence('regression').runner, 'macos-26');
  assert.equal(artifactNames['intel-regression'], 'native-safari-intel-regression.json');
  assert.equal(artifactNames.regression, 'native-safari-regression.json');
  assert.deepEqual([...baseRoutes('intel-regression').keys()], [...baseRoutes('regression').keys()]);
});

// A fake WebDriver command records every request; `failing` names a fixture that reports assertion failures.
const origin = 'http://127.0.0.1:1';
const observation = (fixture, failing) => {
  const failed = fixture.name === failing;
  const [firstName, ...rest] = fixture.caseNames;
  const report = fixture.marker
    ? {status: failed ? 'failed' : 'pass', results: [{name: firstName, status: failed ? 'failed' : 'pass'},
      ...rest.map(name => ({name, status: 'pass'}))]}
    : {status: failed ? 'failed' : 'passed', [firstName]: failed ? 'failed assertion' : 'passed',
      ...Object.fromEntries(rest.map(name => [name, 'passed']))};
  return {text: JSON.stringify(report), marker: fixture.marker ? report.status : null};
};
const fakeCommand = failing => {
  const calls = [];
  let url = '';
  const command = async (path, data, timeout) => {
    calls.push({path, url: data?.url, script: data?.script, args: data?.args, timeout});
    if (path === '/url') url = data.url;
    if (path === '/execute/async') return {page: false};
    if (path !== '/execute/sync') return null;
    if (!data.args.length) return {width: 800, height: 600, dpr: 1};
    return observation(fixtures.find(({name}) => url.endsWith(`/${name}.html`)), failing);
  };
  return {calls, command};
};
const runStage = async (mode, failing) => {
  const evidence = createEvidence(mode);
  const {calls, command} = fakeCommand(failing);
  await stages[mode](evidence, origin, command, new AbortController().signal);
  return {evidence, calls};
};

test('Intel mode makes the same fixture calls as the required gate and never calls the probe', async () => {
  assert.deepEqual(fixtures.map(({name, caseNames}) => [name, caseNames.length]),
    [['capture-gaps-regression', 110], ['css-boundary-regression', 19], ['exclusion-regression', 13]]);
  const intel = await runStage('intel-regression');
  const gate = await runStage('regression');
  assert.deepEqual(intel.calls, gate.calls);
  assert.deepEqual(intel.evidence.fixtures, gate.evidence.fixtures);
  assert.equal(intel.evidence.outcome, 'passed');
  assert.deepEqual(intel.calls.filter(({path}) => path === '/url').map(({url}) => url), [
    `${origin}/test/browser/capture-gaps-regression.html`,
    `${origin}/css-boundary-regression.html`,
    `${origin}/exclusion-regression.html`,
  ]);
  assert.ok(intel.calls.every(({path, url, script}) => path !== '/execute/async' && script !== canvasProbeScript &&
    !Object.values(probeRoutes).some(route => url?.endsWith(route))));
});

test('Intel mode keeps a product failure as a fixture failure', async () => {
  for (const {name} of fixtures) {
    const intel = await runStage('intel-regression', name);
    const gate = await runStage('regression', name);
    assert.equal(intel.evidence.fixtures[name].outcome, 'product-failure', name);
    assert.equal(intel.evidence.outcome, 'fixture-failure', name);
    assert.deepEqual(intel.evidence.fixtures, gate.evidence.fixtures, name);
  }
});

// Bound a job at the next job-level line (key or comment).
const jobBlock = (workflow, key) => {
  const start = workflow.indexOf(`  ${key}:\n`);
  assert.ok(start >= 0, key);
  const end = start + 1 + workflow.slice(start + 1).search(/\n {2}\S/);
  assert.ok(end > start, key);
  return workflow.slice(start, end);
};

test('Intel job mirrors the required gate steps with only its label, mode, and artifact changed', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/verify.yml', import.meta.url), 'utf8');
  const gate = jobBlock(workflow, 'native-safari');
  const intel = jobBlock(workflow, 'native-safari-intel-regression');
  assert.match(gate, /runs-on: macos-26\n/);
  assert.ok(!gate.includes('intel') && !gate.includes('continue-on-error'));
  assert.match(intel, /runs-on: macos-15-intel\n/);
  for (const text of ['continue-on-error', 'matrix', diagnosticRunnerEnv, 'canvas-diagnostics', 'RUNNER_ARCH:']) {
    assert.ok(!intel.includes(text), text);
  }

  // Remove only the runner record step, then map the gate into the Intel job.
  const recordStart = intel.indexOf('      - name: Record qualification runner\n');
  const recordEnd = intel.indexOf('      - name: Test Safari result validation\n');
  assert.ok(recordStart > 0 && recordEnd > recordStart);
  const record = intel.slice(recordStart, recordEnd);
  assert.ok(!record.includes('>>') && !record.includes('GITHUB_ENV') && !record.includes('GITHUB_OUTPUT'));
  const replacements = [
    ['  native-safari:\n', '  native-safari-intel-regression:\n'],
    ['    name: Native Safari\n', '    name: Native Safari Intel Regression (macos-15-intel)\n'],
    ['    runs-on: macos-26\n', '    runs-on: macos-15-intel\n'],
    ['run: node --test test/browser/native-safari-regression.test.mjs\n',
      'run: node --test test/browser/native-safari-regression.test.mjs ' +
      'test/browser/native-safari-intel-regression.test.mjs\n'],
    ['name: Run native Safari regressions\n', 'name: Run native Safari Intel regressions\n'],
    ['run: node scripts/native-safari-regression.mjs\n', 'run: node scripts/native-safari-regression.mjs --intel-regression\n'],
    ['name: Upload Safari result evidence\n', 'name: Upload Safari Intel result evidence\n'],
    ['name: native-safari-regression\n', 'name: native-safari-intel-regression\n'],
    ['/native-safari-regression.json\n', '/native-safari-intel-regression.json\n'],
  ];
  let expected = gate;
  for (const [from, to] of replacements) {
    assert.equal(expected.split(from).length, 2, from);
    expected = expected.replace(from, to);
  }
  assert.equal(intel.slice(0, recordStart) + intel.slice(recordEnd), expected);
});
