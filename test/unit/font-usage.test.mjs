import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fontRangeMatcher} from '../../dist/dom/font-usage.js';

test('keeps boundaries, supplementary characters, wildcard lists and normalized Hangul',()=>{
  const matches=fontRangeMatcher('A가😀');
  for(const range of ['U+0041','U+40-41','U+41-45','u+ac??','U+1100','U+300, U+1F6??','U+1F600','U+?????'])
    assert.equal(matches(range),true,range);
  for(const range of ['U+42','U+1F601-1FFFF','U+1F5??, U+4E00','U+21-40, U+42-80'])
    assert.equal(matches(range),false,range);
  assert.ok(fontRangeMatcher('가')('U+AC00'));
  // The space face defines line metrics even when no space is rendered.
  for(const text of ['a\nb','가각간'])assert.ok(fontRangeMatcher(text)('U+0-FF'));
});
test('ambiguous text or descriptors preserve font resources',()=>{
  const matches=fontRangeMatcher('x');
  for(const range of ['','U+Z','U+100-10','U+110000','U+0-1, bad','U+?1','U+???????','U+0??-1??'])
    assert.equal(matches(range),true,range);
  assert.ok(fontRangeMatcher('soft\u00adhyphen')('U+2010'));
});
test('keeps intermediate compositions when text runs can combine differently',()=>{
  assert.ok(fontRangeMatcher('A\u030a\u0301')('U+00C5'));
  assert.ok(fontRangeMatcher('각')('U+AC00'));
});
