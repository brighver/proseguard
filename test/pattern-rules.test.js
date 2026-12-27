import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patternRules } from '../src/rules/index.js';
import { lintText } from '../src/lint.js';

for (const rule of patternRules) {
  test(`${rule.code} flags its bad examples`, () => {
    const bad = rule.examples?.bad ?? [];
    assert.ok(bad.length > 0, `${rule.code} needs at least one bad example`);
    for (const text of bad) {
      const codes = lintText(text).map((finding) => finding.code);
      assert.ok(codes.includes(rule.code), `expected ${rule.code} to flag: ${text}`);
    }
  });

  test(`${rule.code} accepts its good examples`, () => {
    const good = rule.examples?.good ?? [];
    assert.ok(good.length > 0, `${rule.code} needs at least one good example`);
    for (const text of good) {
      const hits = lintText(text).filter((finding) => finding.code === rule.code);
      assert.equal(hits.length, 0, `unexpected ${rule.code} hit in: ${text}`);
    }
  });

  test(`${rule.code} has metadata and a non-empty message`, () => {
    assert.ok(rule.description, `${rule.code} needs a description`);
    assert.ok(rule.message, `${rule.code} needs a message`);
    assert.ok(['error', 'warn', 'info'].includes(rule.severity), `${rule.code} has an invalid severity`);
    if (rule.map) {
      for (const value of Object.values(rule.map)) {
        assert.ok(typeof value === 'string' && value.length > 0, `${rule.code} has an empty replacement`);
      }
    }
  });
}

test('rule codes are unique', () => {
  const codes = patternRules.map((rule) => rule.code);
  assert.equal(new Set(codes).size, codes.length);
});

test('map-based rules fill in the replacement in the message', () => {
  const finding = lintText('Please recieve it.').find((item) => item.code === 'SPELL-02');
  assert.ok(finding, 'expected SPELL-02 finding');
  assert.equal(finding.replacement, 'receive');
  assert.match(finding.message, /'recieve' -> 'receive'/);
});
