import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExport, parseImport } from '../public/js/admin/validators.js';

const project = {
  title: 'App', category: 'Apps', summary: '', status: 'active', is_published: true,
  android_url: 'https://example.com/a.apk', android_lite_url: 'https://example.com/lite.apk', image_url: 'x.png',
};

test('export keeps the APK links and drops image_url; import round-trips them', () => {
  const data = buildExport([project]);
  assert.equal('image_url' in data.projects[0], false);
  const { rows, errors } = parseImport(JSON.stringify(data));
  assert.equal(errors.length, 0);
  assert.equal(rows[0].android_url, project.android_url);
  assert.equal(rows[0].android_lite_url, project.android_lite_url);
});

test('old export files with image_url still import', () => {
  const { rows, errors } = parseImport(JSON.stringify([{ ...project, image_url: 'javascript:old' }]));
  assert.equal(errors.length, 0);
  assert.equal(rows.length, 1);
});
