import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import caseManifest from '../../scripts/native-safari-cases.json' with {type: 'json'};
import {fixtures, validateResult, WebDriverError} from '../../scripts/native-safari-regression.mjs';

const flat = {caseNames: ['first', 'second']};
const rows = {...flat, marker: 'cssBoundaryRegression'};
const first = {name: 'first', status: 'pass', pngBytes: 42};
const second = {name: 'second', status: 'pass', error: 'EXPECTED_ERROR'};
const read = (report, marker, fixture = rows) =>
  validateResult({text: JSON.stringify(report), marker}, fixture);

// Each digest pins the fixture source and its reviewed list of expanded case names.
const inventory = [
  ['capture-gaps-regression', null, 110, '45c56b59405e19a28437608ebbeda8bc9b413b06bcba555d1dce777786f8ff4d'],
  ['css-boundary-regression', 'cssBoundaryRegression', 19, '38ce3dadf10656a67249b235977e87b3882b64e72dfbd07c4fd8e69593eeed24'],
  ['exclusion-regression', 'exclusionRegression', 13, '7f354da61506965c85840c49e31c45d2c6b1c606a68371c9d1e5058999768e19'],
];

test('manifest inventories all three reviewed fixture sources', () => {
  assert.deepEqual(Object.keys(caseManifest).sort(), inventory.map(([name]) => name).sort());
  assert.deepEqual(fixtures.map(({name, marker}) => [name, marker ?? null]), inventory.map(entry => entry.slice(0, 2)));
  for (const [name, , count, inventorySha256] of inventory) {
    const source = readFileSync(new URL(`./${name}.mjs`, import.meta.url));
    const names = caseManifest[name];
    assert.equal(names.length, count, name);
    assert.equal(new Set(names).size, count, name);
    assert.ok(names.every(caseName => typeof caseName === 'string' && caseName.trim() && caseName !== 'status'), name);
    const digest = createHash('sha256').update(source).update(JSON.stringify(names)).digest('hex');
    assert.equal(digest, inventorySha256, `${name} source or manifest changed`);
  }
});

for (const fixture of fixtures) {
  const {name, marker} = fixture;
  const caseNames = caseManifest[name];
  const snapshot = names => marker
    ? read({status: 'pass', results: names.map(name => ({name, status: 'pass'}))}, 'pass', fixture)
    : read({status: 'passed', ...Object.fromEntries(names.map(name => [name, 'passed']))}, null, fixture);

  test(`${name} accepts the complete inventory in any order`, () => {
    assert.equal(snapshot(caseNames.toReversed()).outcome, 'passed');
  });

  test(`${name} rejects a same-count replacement, missing case and duplicate wrong name`, () => {
    const [firstName, , ...rest] = caseNames;
    const unexpected = 'unexpected-case';
    assert.ok(!caseNames.includes(unexpected));
    assert.equal(snapshot([firstName, unexpected, ...rest]).outcome, 'invalid-report', 'replacement');
    assert.equal(snapshot([firstName, ...rest]).outcome, 'invalid-report', 'missing');
    assert.equal(snapshot([unexpected, unexpected, ...rest]).outcome, 'invalid-report', 'duplicate wrong name');
  });
}

test('flat report rejects a repeated JSON key even when all expected names are present', () => {
  const text = '{"status":"passed","first":"passed","second":"passed","\\u0073econd":"passed"}';
  assert.equal(validateResult({text, marker: null}, flat).outcome, 'invalid-report');
});

test('preserves known WebDriver error classes and replaces unrecognized values', () => {
  assert.equal(new WebDriverError('session not created').message, 'session not created');
  assert.equal(new WebDriverError('session not created: driver detail').message, 'unclassified WebDriver response');
});

test('accepts both terminal schemas and retains every case and metric', () => {
  const map = {status: 'passed', first: 'passed', second: 'passed'};
  assert.deepEqual(read(map, null, flat), {outcome: 'passed', report: map});
  const report = {status: 'pass', results: [first, second], revision: 'example'};
  assert.deepEqual(read(report, 'pass'), {outcome: 'passed', report});
});

test('keeps polling placeholders and incomplete completion markers', () => {
  for (const value of [
    validateResult({text: '', marker: null}, flat),
    validateResult({text: 'Running', marker: null}, rows),
    read({first: 'passed', second: 'passed'}, null, flat),
    read({status: 'running', results: [first]}, null),
    read({status: 'pass', results: [first, second]}, null),
  ]) assert.equal(value.outcome, 'pending');
});

test('rejects success markers without a complete, unique, terminal case list', () => {
  assert.equal(read({status: 'passed'}, null, flat).outcome, 'invalid-report');
  assert.equal(read({status: 'passed', first: 'passed'}, null, flat).outcome, 'invalid-report');
  for (const results of [[], [first], [first, first], [first, {...second, status: 'running'}]]) {
    assert.equal(read({status: 'pass', results}, 'pass').outcome, 'invalid-report');
  }
});

test('rejects malformed reports and conflicting aggregate or DOM status', () => {
  assert.equal(validateResult({text: '{"status":', marker: 'pass'}, rows).outcome, 'invalid-report');
  assert.equal(validateResult({text: 'x'.repeat(131073), marker: 'pass'}, rows).outcome, 'invalid-report');
  assert.equal(read({status: 'pass', results: [first, second]}, 'failed').outcome, 'invalid-report');
  assert.equal(read({status: 'failed', results: [first, second]}, 'failed').outcome, 'invalid-report');
  assert.equal(read({status: 'passed', first: 'passed', second: 'failed assertion'}, null, flat).outcome, 'invalid-report');
});

test('returns product assertion failures with the original completed report', () => {
  const map = {status: 'failed', first: 'passed', second: 'failed assertion'};
  assert.deepEqual(read(map, null, flat), {outcome: 'product-failure', report: map});
  const report = {status: 'failed', results: [first, {...second, status: 'failed'}]};
  assert.deepEqual(read(report, 'failed'), {outcome: 'product-failure', report});
});
