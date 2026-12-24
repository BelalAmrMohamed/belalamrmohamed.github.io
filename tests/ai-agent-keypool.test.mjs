import test from 'node:test';
import assert from 'node:assert/strict';
import { getNextKey, getKeySequence, hasPlatformKeys } from '../api/ai-agent/_keyPool.js';
import { isSupportedProvider } from '../api/ai-agent/_providerClients.js';

function withEnv(vars, fn) {
  const previous = {};
  for (const [k, v] of Object.entries(vars)) {
    previous[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    fn();
  } finally {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test('hasPlatformKeys returns false for missing or unknown providers', () => {
  withEnv({ AI_AGENT_GOOGLE_KEYS: undefined }, () => {
    assert.equal(hasPlatformKeys('google'), false);
    assert.equal(hasPlatformKeys('unknown-provider'), false);
    assert.equal(getNextKey('google'), null);
    assert.deepEqual(getKeySequence('google'), []);
  });
});

test('getKeySequence trims whitespace and deduplicates keys', () => {
  withEnv({ AI_AGENT_GOOGLE_KEYS: ' key-a , key-b, key-a , , key-c ' }, () => {
    assert.equal(hasPlatformKeys('google'), true);
    const seq = getKeySequence('google');
    assert.equal(seq.length, 3);
    assert.deepEqual([...seq].sort(), ['key-a', 'key-b', 'key-c']);
    const next = getNextKey('google');
    assert.equal(next.poolSize, 3);
    assert.equal(next.key, seq[0]);
  });
});

test('isSupportedProvider accepts only known providers', () => {
  assert.equal(isSupportedProvider('google'), true);
  assert.equal(isSupportedProvider('deepseek'), true);
  assert.equal(isSupportedProvider('claude'), true);
  assert.equal(isSupportedProvider('openai'), false);
  assert.equal(isSupportedProvider(''), false);
});
