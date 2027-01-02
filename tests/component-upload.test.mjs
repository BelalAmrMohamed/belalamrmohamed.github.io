import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHtmlPreview } from '../api/_lib/previewBuild.js';
import { createHandler } from '../api/preview-build.js';
import { readZip, planComponent, diffUpload, COVER_VIDEO_ZIP_MAX_BYTES } from '../public/js/admin/component-zip.js';
import { isGeneratedPreview, MAX_PREVIEW_CHARS } from '../public/js/site/component-model.js';

const bytes = (s) => new TextEncoder().encode(s);
const entries = (files) => Object.entries(files).map(([path, s]) => ({ path, bytes: bytes(s) }));

// Minimal stored (uncompressed) ZIP.
function zip(files) {
  const u16 = (n) => [n & 255, (n >> 8) & 255];
  const u32 = (n) => [...u16(n & 65535), ...u16(n >>> 16)];
  const body = []; const central = [];
  for (const [path, text] of Object.entries(files)) {
    const name = bytes(path); const data = bytes(text); const offset = body.length;
    body.push(...u32(0x04034b50), ...Array(14).fill(0), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0, 0, ...name, ...data);
    central.push(...u32(0x02014b50), ...Array(16).fill(0), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...Array(12).fill(0), ...u32(offset), ...name);
  }
  const n = Object.keys(files).length;
  return new Uint8Array([...body, ...central, ...u32(0x06054b50), 0, 0, 0, 0, ...u16(n), ...u16(n), ...u32(central.length), ...u32(body.length), 0, 0]).buffer;
}

test('zip: wrapped folder, loose files, cover and meta', async () => {
  const plan = planComponent(await readZip(zip({
    'btn/meta.json': '{"title":"Button"}', 'btn/index.html': '<p></p>', 'btn/cover.png': 'x', '__MACOSX/a': '1',
  })), 'whatever.zip');
  assert.equal(plan.slug, 'btn');
  assert.equal(plan.title, 'Button');
  assert.equal(plan.cover.type, 'image/png');
  assert.equal(plan.coverVideo, null);
  assert.deepEqual(plan.variants.map((v) => [v.format, v.files.map((f) => f.path)]), [['html_css_js', ['index.html']]]);
});

test('zip: cover.mp4 with or without cover.png poster succeeds; >3MB fails', async () => {
  const plan = planComponent(await readZip(zip({
    'card/meta.json': '{"title":"Video Card"}',
    'card/index.html': '<p>hi</p>',
    'card/cover.png': 'png-bytes',
    'card/cover.mp4': 'mp4-bytes',
  })), 'card.zip');
  assert.equal(plan.slug, 'card');
  assert.equal(plan.cover.type, 'image/png');
  assert.equal(plan.coverVideo.type, 'video/mp4');
  assert.equal(plan.coverVideo.name, 'cover.mp4');
  assert.deepEqual(plan.variants.map((v) => v.files.map((f) => f.path)), [['index.html']]);

  const noPoster = planComponent(entries({ 'index.html': '<p></p>', 'cover.mp4': 'mp4' }), 'no-poster.zip');
  assert.equal(noPoster.cover, null);
  assert.equal(noPoster.coverVideo.type, 'video/mp4');

  assert.throws(
    () => planComponent([
      { path: 'index.html', bytes: bytes('<p></p>') },
      { path: 'cover.png', bytes: bytes('png') },
      { path: 'cover.mp4', bytes: new Uint8Array(COVER_VIDEO_ZIP_MAX_BYTES + 1) },
    ], 'too-big.zip'),
    /3 MB/,
  );
});

test('zip: react with demo, and errors', () => {
  const [v] = planComponent(entries({ 'src/A.tsx': 'export default () => null', 'demo.tsx': 'd' }), 'My Card.zip').variants;
  assert.equal(v.format, 'react_ts_tailwind');
  assert.equal(v.demo, 'd');
  assert.equal(v.files.length, 1);
  assert.throws(() => planComponent(entries({ 'a.css': '' }), 'a.zip'), /entry file/);
});

test('html preview inlines css and bundles modules', async () => {
  const html = await buildHtmlPreview([
    { path: 'index.html', is_entry: true, source: '<head><link rel="stylesheet" href="a.css"></head><body><script type="module" src="demo.js"></script></body>' },
    { path: 'a.css', source: '.x{color:red}' },
    { path: 'demo.js', source: "import { hi } from './lib.js'; console.log(hi);" },
    { path: 'lib.js', source: "export const hi = 'bundled-value';" },
  ]);
  assert.ok(isGeneratedPreview(html));
  assert.match(html, /color:red/);
  assert.match(html, /bundled-value/);
  assert.doesNotMatch(html, /import \{|src="demo.js"/);
  await assert.rejects(buildHtmlPreview([{ path: 'index.html', is_entry: true, source: '<script src="nope.js"></script>' }]), /nope\.js/);
});

test('html preview of several large files fits the preview limit, which still applies', async () => {
  const build = (size) => buildHtmlPreview([
    { path: 'index.html', is_entry: true, source: '<head><link rel="stylesheet" href="a.css"><link rel="stylesheet" href="b.css"></head>' },
    { path: 'a.css', source: 'a'.repeat(size) },
    { path: 'b.css', source: 'b'.repeat(size) },
  ]);
  assert.ok((await build(150000)).length > 300000);
  await assert.rejects(build(MAX_PREVIEW_CHARS / 2), /Generated preview exceeds/);
});

test('preview endpoint is admin only', async () => {
  const call = async (isAdmin) => {
    const handler = createHandler({
      env: { SUPABASE_PUBLISHABLE_KEY: 'k', NEXT_PUBLIC_SUPABASE_URL: 'https://x.test' },
      fetchImpl: async () => ({ ok: true, json: async () => [{ is_admin: isAdmin }] }),
    });
    let status;
    const res = { setHeader() {}, status(c) { status = c; return this; }, json() {} };
    await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { format: 'html_css_js', files: [{ path: 'index.html', source: '<p></p>', is_entry: true }] } }, res);
    return status;
  };
  assert.equal(await call(false), 401);
  assert.equal(await call(true), 200);
});

test('defer is kept, blocked imports fail, src/ is not a wrapper folder', async () => {
  const entry = (source) => ({ path: 'index.html', is_entry: true, source });
  const html = await buildHtmlPreview([entry('<head><script src="a.js" defer></script></head><body><p></p></body>'), { path: 'a.js', source: 'go()' }]);
  assert.ok(html.indexOf('go()') > html.indexOf('<p></p>'));
  await assert.rejects(buildHtmlPreview([entry('<script type="module">import "https://esm.sh/x";</script>')]), /blocked/);
  assert.equal(planComponent(entries({ 'src/A.tsx': 'x' }), 'card.zip').slug, 'card');
});

test('upload diff: added, changed, removed, unchanged and untouched formats', () => {
  const plan = { variants: [{ format: 'html_css_js', files: [{ path: 'index.html', source: 'a\n' }, { path: 'b.js', source: '2' }, { path: 'c.js', source: '3' }] }] };
  const diff = diffUpload(plan, [
    { format: 'html_css_js', files: [{ path: 'index.html', source: 'a\r\n' }, { path: 'b.js', source: '1' }, { path: 'old.css', source: 'x' }, { path: '.preview/index.html', source: 'p' }] },
    { format: 'react_ts_tailwind', files: [] },
  ]);
  assert.deepEqual(diff.formats[0].files.map((f) => `${f.path}:${f.status}`), ['index.html:same', 'b.js:changed', 'c.js:added', 'old.css:removed']);
  assert.deepEqual(diff.untouched, ['react_ts_tailwind']);
});
