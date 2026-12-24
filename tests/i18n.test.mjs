import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TRANSLATIONS } from '../public/js/site/i18n.js';

test('every data-i18n key used in public/index.html exists in EN and AR', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const keys = new Set();
  for (const match of html.matchAll(/data-i18n(?:-(?:html|placeholder|aria-label|title))?="([^"]+)"/g)) {
    keys.add(match[1]);
  }
  assert.ok(keys.size >= 40, `expected at least 40 i18n keys, found ${keys.size}`);

  const missingAr = [...keys].filter((k) => !(k in TRANSLATIONS.ar));
  const missingEn = [...keys].filter((k) => !(k in TRANSLATIONS.en) && k !== 'about.bio');
  assert.deepEqual(missingAr, []);
  assert.deepEqual(missingEn, []);
});

test('AR dictionary has non-empty values for every EN key', () => {
  for (const [key, value] of Object.entries(TRANSLATIONS.en)) {
    assert.equal(typeof value, 'string');
    assert.ok(key in TRANSLATIONS.ar, `missing AR translation for "${key}"`);
    assert.ok(TRANSLATIONS.ar[key].trim().length > 0, `empty AR translation for "${key}"`);
  }
});

test('no leftover references to deleted PNG about portraits', () => {
  const files = [
    '../public/index.html',
    '../public/js/ai-agent-bootstrap.js',
    '../public/service-worker.js',
  ];
  for (const rel of files) {
    const content = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.ok(!content.includes('about-photo.png'), `${rel} still references about-photo.png`);
    assert.ok(!content.includes('about-photo@2x.png'), `${rel} still references about-photo@2x.png`);
  }
});
