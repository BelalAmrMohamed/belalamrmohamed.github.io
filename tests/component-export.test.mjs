import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { bundleText, zipFiles, buildAiPrompt } from '../public/js/site/component-export.js';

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

test('the zip holds each file with its path and content', () => {
  const zip = zipFiles(files);
  const read = `import io,json,sys,zipfile\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\nassert z.testzip() is None\nsys.stdout.buffer.write(json.dumps({n:z.read(n).decode() for n in z.namelist()}).encode())`;
  let out;
  try { out = execFileSync('python3', ['-I', '-c', read], { input: zip }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  assert.deepEqual(JSON.parse(out), Object.fromEntries(files.map((f) => [f.path, f.source])));
});

test('the AI prompt names the framework, the site and every file', () => {
  const prompt = buildAiPrompt({ title: 'A', format: 'React + TypeScript + Tailwind', dependencies: { react: '19.1.0' }, files, host: 'belal-amr.vercel.app' });
  for (const part of ['React + TypeScript + Tailwind', 'belal-amr.vercel.app', 'react@19.1.0', '### src/A.tsx', '### src/data.ts', 'project']) assert.ok(prompt.includes(part), part);
});
