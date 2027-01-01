import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleText, zipFiles, buildAiPrompt } from '../public/js/site/component-export.js';
import { readZip } from '../public/js/admin/component-zip.js';

const files = [
  { path: 'src/A.tsx', source: 'export default () => `x`;\n' },
  { path: 'src/data.ts', source: 'export const name = "بلال";\n' },
];

test('copying a multi-file component includes every file', () => {
  const text = bundleText(files);
  assert.match(text, /\/\/ src\/A\.tsx/);
  assert.match(text, /\/\/ src\/data\.ts/);
  assert.equal(bundleText([files[0]]), files[0].source);
});

test('the zip holds each file with its path and content', async () => {
  const entries = await readZip(new Uint8Array(zipFiles(files)).buffer);
  const out = Object.fromEntries(entries.map((e) => [e.path, new TextDecoder().decode(e.bytes)]));
  assert.deepEqual(out, Object.fromEntries(files.map((f) => [f.path, f.source])));
});

test('the AI prompt names the framework, the site and every file', () => {
  const prompt = buildAiPrompt({ title: 'A', format: 'React + TypeScript + Tailwind', dependencies: { react: '19.1.0' }, files, host: 'belal-amr.vercel.app' });
  for (const part of ['React + TypeScript + Tailwind', 'belal-amr.vercel.app', 'react@19.1.0', '### src/A.tsx', '### src/data.ts', 'project']) assert.ok(prompt.includes(part), part);
});
